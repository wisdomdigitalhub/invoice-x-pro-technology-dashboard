#!/usr/bin/env python3
"""Render one personalised daily Invoice X Pro MP4 per approved representative or active Website Team member."""
import os, json, math, wave, hashlib, subprocess, tempfile, random, time
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import quote
import requests
from PIL import Image, ImageDraw, ImageFont
from google.oauth2 import service_account
from google.auth.transport.requests import Request

PROJECT = os.environ["FIREBASE_PROJECT_ID"]
SA = json.loads(os.environ["GOOGLE_SERVICE_ACCOUNT_JSON"])
CLOUD = os.environ["CLOUDINARY_CLOUD_NAME"]
API_KEY = os.environ["CLOUDINARY_API_KEY"]
API_SECRET = os.environ["CLOUDINARY_API_SECRET"]
BASE = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents"
SCOPE = ["https://www.googleapis.com/auth/datastore"]
MARKETING_URL = "https://wisdomdigitalhub.github.io/invoice-x-pro-technology-dashboard/"
CAMPAIGNS = [
 ("business-control", "Your business deserves better management", "Stop losing time between invoices, receipts and customer records. Invoice X Pro brings essential business tools together so you can work smarter and look more professional.", "Create your business account today. Use the referral code shown in this video."),
 ("professional-image", "Make every transaction look professional", "A professional business experience builds trust. Create invoices and receipts, organize customer information and manage your business with Invoice X Pro.", "Get started with Invoice X Pro. Register with my personal referral code."),
 ("small-business", "Small business. Smarter tools.", "You do not need a complicated office to manage your business properly. Invoice X Pro helps business owners handle everyday invoicing, receipts and customer workflows.", "Visit the registration link and enter my referral code."),
 ("time-saving", "Spend less time on paperwork", "Your time should go into serving customers and growing your business, not repeating paperwork. Discover the business tools available with Invoice X Pro.", "Join Invoice X Pro today using my referral code."),
 ("growth-ready", "Build a business that is ready to grow", "As your business grows, your records should grow with it. Invoice X Pro gives you a more organized way to manage transactions and customer activity.", "Register today and use the personal code displayed on this video."),
 ("customer-trust", "Give your customers a better experience", "Clear invoices, organized receipts and better customer records help your business communicate with confidence. Make Invoice X Pro part of your daily workflow.", "Create an account through my link and enter my referral code."),
 ("digital-business", "Take your business operations digital", "Move beyond scattered notes and manual paperwork. Explore Invoice X Pro and discover tools designed to make business management easier.", "Start with Invoice X Pro today. My referral code is displayed here.")]

def auth():
    creds = service_account.Credentials.from_service_account_info(SA, scopes=SCOPE)
    creds.refresh(Request())
    return creds.token

def decode(v):
    if "stringValue" in v: return v["stringValue"]
    if "integerValue" in v: return int(v["integerValue"])
    if "doubleValue" in v: return float(v["doubleValue"])
    if "booleanValue" in v: return v["booleanValue"]
    if "timestampValue" in v: return v["timestampValue"]
    if "mapValue" in v: return {k:decode(x) for k,x in v["mapValue"].get("fields",{}).items()}
    if "arrayValue" in v: return [decode(x) for x in v["arrayValue"].get("values",[])]
    if "nullValue" in v: return None
    return None

def encode(v):
    if v is None: return {"nullValue":None}
    if isinstance(v,bool): return {"booleanValue":v}
    if isinstance(v,int): return {"integerValue":str(v)}
    if isinstance(v,float): return {"doubleValue":v}
    if isinstance(v,list): return {"arrayValue":{"values":[encode(x) for x in v]}}
    if isinstance(v,dict): return {"mapValue":{"fields":{k:encode(x) for k,x in v.items()}}}
    return {"stringValue":str(v)}

def headers(token): return {"Authorization":f"Bearer {token}","Content-Type":"application/json"}
def get_doc(token, path):
    r=requests.get(f"{BASE}/{path}",headers=headers(token),timeout=30)
    if r.status_code==404:return None
    r.raise_for_status();d=r.json();return {k:decode(v) for k,v in d.get("fields",{}).items()}
def set_doc(token,path,data):
    fields={k:encode(v) for k,v in data.items()}
    r=requests.patch(f"{BASE}/{path}",headers=headers(token),json={"fields":fields},timeout=30)
    r.raise_for_status()
def query_collection(token, collection, field=None, value=None, limit=500):
    structured={"from":[{"collectionId":collection}],"limit":limit}
    if field is not None:
        structured["where"]={"fieldFilter":{"field":{"fieldPath":field},"op":"EQUAL","value":encode(value)}}
    r=requests.post(BASE+":runQuery",headers=headers(token),json={"structuredQuery":structured},timeout=45)
    r.raise_for_status()
    out=[]
    for row in r.json():
        d=row.get("document")
        if d:
            out.append((d["name"].split("/")[-1],{k:decode(v) for k,v in d.get("fields",{}).items()}))
    return out

def accepted_reps(token):
    # Standard sales representatives must have been approved by an administrator.
    reps=query_collection(token,"users","role","rep")
    out=[]
    for uid,profile in reps:
        if str(profile.get("status","")).lower()=="accepted":
            out.append((uid,profile))
    return out

def active_team_members(token):
    # A teamMembers/{uid} document is created only after the admin activates the member.
    # Require status=active; pending applications and unselected applicants are excluded.
    members=query_collection(token,"teamMembers","status","active")
    out=[]
    for uid,member in members:
        if str(member.get("status","")).lower()!="active":
            continue
        profile=get_doc(token,f"users/{uid}") or {}
        if profile.get("role")!="teamMember" or str(profile.get("teamStatus","")).lower()!="active":
            continue
        code=str(member.get("referralCode") or member.get("accountCode") or "").strip().upper()
        if not code:
            continue
        profile=dict(profile)
        profile["accountCode"]=code
        profile["fullName"]=profile.get("fullName") or member.get("fullName") or profile.get("name") or "Invoice X Pro Team Member"
        profile["_marketingRole"]="teamMember"
        out.append((uid,profile))
    return out

def all_eligible_promoters(token):
    # Merge both populations by UID so nobody receives duplicate videos.
    combined={}
    for uid,profile in accepted_reps(token):
        combined[uid]=profile
    for uid,profile in active_team_members(token):
        combined[uid]=profile
    return sorted(combined.items(),key=lambda item:(str(item[1].get("fullName","")).lower(),item[0]))

def campaign_for_today(now):
    day=now.timetuple().tm_yday
    return CAMPAIGNS[(day-1)%len(CAMPAIGNS)]

def font(size,bold=False):
    p="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    return ImageFont.truetype(p,size)

def wrap(draw,text,fnt,max_width):
    words=str(text).split(); lines=[]; line=""
    for w in words:
        t=(line+" "+w).strip()
        if draw.textbbox((0,0),t,font=fnt)[2] <= max_width: line=t
        else:
            if line: lines.append(line)
            line=w
    if line: lines.append(line)
    return lines

def draw_center(draw,text,y,fnt,fill,width=620,spacing=14):
    lines=wrap(draw,text,fnt,width)
    for line in lines:
        box=draw.textbbox((0,0),line,font=fnt); x=(720-(box[2]-box[0]))//2
        draw.text((x,y),line,font=fnt,fill=fill,stroke_width=0); y += box[3]-box[1]+spacing
    return y

def make_scene(path, eyebrow, title, body, code, link, scene_no, seed, rep_name=""):
    """Premium editorial motion-card artwork; each person/day gets a stable visual variant."""
    palettes=[
      ((7,17,39),(18,51,91),(240,194,112),(245,248,255),(177,198,224)),
      ((12,22,39),(30,65,83),(102,220,196),(248,250,252),(183,211,211)),
      ((20,15,43),(54,35,91),(197,164,255),(250,247,255),(203,190,229)),
      ((9,26,34),(19,76,78),(245,177,106),(255,250,241),(196,218,207))
    ]
    bg1,bg2,accent,white,muted=palettes[seed%len(palettes)]
    im=Image.new("RGB",(720,1280)); pix=im.load()
    for y in range(1280):
        t=y/1279
        row=tuple(int(bg1[c]*(1-t)+bg2[c]*t) for c in range(3))
        for x in range(720): pix[x,y]=row
    d=ImageDraw.Draw(im,"RGBA"); rng=random.Random(seed+scene_no*97)
    # Large, soft geometric forms create depth without visual clutter.
    d.ellipse((430,-170,850,250),outline=(*accent,65),width=3)
    d.ellipse((470,-120,790,200),outline=(*accent,35),width=2)
    d.ellipse((-220,870,260,1350),outline=(*accent,55),width=3)
    for i in range(34):
        x=rng.randrange(24,696); y=rng.randrange(150,1170); r=rng.randrange(1,4)
        d.ellipse((x-r,y-r,x+r,y+r),fill=(*accent,rng.randrange(35,100)))
    # Brand header
    d.rounded_rectangle((38,38,682,1242),radius=34,outline=(*accent,105),width=2)
    d.rounded_rectangle((62,64,658,145),radius=18,fill=(255,255,255,13),outline=(255,255,255,30),width=1)
    d.rounded_rectangle((82,86,112,116),radius=8,fill=(*accent,255))
    d.text((128,101),"INVOICE X PRO",font=font(27,True),fill=white,anchor="lm")
    d.text((634,102),"TECHNOLOGY",font=font(12,True),fill=(*accent,255),anchor="rm")
    # Scene marker
    d.rounded_rectangle((72,194,290,236),radius=18,fill=(*accent,30),outline=(*accent,125),width=1)
    d.text((181,215),eyebrow.upper()[:30],font=font(14,True),fill=(*accent,255),anchor="mm")
    # Three distinct editorial compositions, selected deterministically per person/day.
    style=seed%3
    if style==0:
        d.rounded_rectangle((62,278,658,850),radius=28,fill=(3,10,25,75),outline=(255,255,255,30),width=1)
        d.rounded_rectangle((92,314,101,404),radius=4,fill=(*accent,255))
        y=draw_center(d,title,330,font(49 if len(title)<27 else 42,True),white,510,13)
        draw_center(d,body,min(y+26,575),font(23),(*muted,255),510,13)
    elif style==1:
        d.rounded_rectangle((62,278,658,850),radius=28,fill=(255,255,255,12),outline=(*accent,95),width=2)
        d.text((604,322),f"0{scene_no+1}",font=font(42,True),fill=(*accent,120),anchor="ra")
        d.rounded_rectangle((92,320,101,410),radius=4,fill=(*accent,255))
        y=350
        for line in wrap(d,title,font(48 if len(title)<27 else 40,True),470):
            d.text((126,y),line,font=font(48 if len(title)<27 else 40,True),fill=white)
            y+=60
        y+=28
        for line in wrap(d,body,font(22),470):
            d.text((126,y),line,font=font(22),fill=(*muted,255))
            y+=36
    else:
        d.rounded_rectangle((62,278,658,850),radius=28,fill=(3,10,25,82),outline=(255,255,255,35),width=1)
        d.polygon([(62,278),(658,278),(658,420),(62,520)],fill=(*accent,18))
        d.text((360,365),title.upper(),font=font(44 if len(title)<25 else 37,True),fill=white,anchor="mm",align="center")
        d.line((130,475,590,475),fill=(*accent,210),width=3)
        draw_center(d,body,535,font(24),(*muted,255),500,15)
    # Bottom personal identity / call-to-action cards
    if rep_name:
        d.text((360,910),"YOUR INVOICE X PRO CONTACT",font=font(15,True),fill=(*accent,255),anchor="mm")
        d.text((360,956),rep_name[:34],font=font(31,True),fill=white,anchor="mm")
    if code:
        d.rounded_rectangle((78,1000,642,1138),radius=22,fill=(255,255,255,17),outline=(*accent,170),width=2)
        d.text((360,1035),"PERSONAL REFERRAL CODE",font=font(15,True),fill=(*accent,255),anchor="mm")
        d.text((360,1090),code,font=font(42,True),fill=white,anchor="mm")
    if scene_no==6:
        d.rounded_rectangle((76,990,644,1152),radius=22,fill=(*accent,28),outline=(*accent,190),width=2)
        d.text((360,1025),"START HERE — USE MY PERSONAL LINK",font=font(15,True),fill=(*accent,255),anchor="mm")
        short=link.replace("https://","")
        draw_center(d,short,1060,font(16,True),white,500,5)
    # Footer progress line and page marker
    d.rounded_rectangle((90,1182,630,1188),radius=3,fill=(255,255,255,35))
    d.rounded_rectangle((90,1182,90+540*(scene_no+1)/7,1188),radius=3,fill=(*accent,255))
    d.text((360,1210),"SMART BUSINESS. BETTER MANAGEMENT.",font=font(12,True),fill=(*muted,255),anchor="mm")
    im.save(path,quality=95)

def music_asset_path():
    """Return the Mixkit-licensed track downloaded by the GitHub Actions workflow."""
    path = Path(__file__).resolve().parents[1] / "assets" / "audio" / "close-up-mixkit.mp3"
    if not path.is_file() or path.stat().st_size < 100_000:
        raise RuntimeError("Licensed Mixkit soundtrack is missing. The workflow must download it before rendering.")
    return path


def render_mp4(out, rep, campaign, code, link, date_key):
    uid=rep[0]; profile=rep[1]; name=str(profile.get("fullName") or profile.get("name") or "Invoice X Pro Representative").strip()
    seed=int(hashlib.sha256((uid+date_key+code).encode()).hexdigest()[:8],16)
    headline,script,cta=campaign[1],campaign[2],campaign[3]
    scenes=[
      ("A BETTER BUSINESS DAY","WORK WITH CLARITY","Bring everyday invoicing, receipts and customer records into one more organised workflow."),
      ("LESS ADMIN. MORE MOMENTUM.","YOUR TIME MATTERS","Spend less time repeating paperwork and more time serving customers and building your business."),
      ("ONE SMARTER WORKFLOW","MEET INVOICE X PRO","Explore practical digital tools designed to make business management feel simpler and more professional."),
      ("BUILT FOR EVERYDAY BUSINESS",headline,script),
      ("YOUR PERSONAL BUSINESS CONTACT",name,"Connect with me to discover how Invoice X Pro can support your business."),
      ("YOUR CODE. YOUR CONNECTION.","PERSONAL REFERRAL", "Use the personal code below when you create your Invoice X Pro account."),
      ("TAKE THE NEXT STEP","GET STARTED TODAY",cta)
    ]
    with tempfile.TemporaryDirectory() as td:
        td=Path(td); concat=td/"scenes.txt"
        lines=[]
        for i,(ey,title,body) in enumerate(scenes):
            p=td/f"scene{i}.png";make_scene(p,ey,title,body,code if i==5 else "",link,i,seed,name if i==4 else "");lines += [f"file '{p.as_posix()}'", "duration 4"]
        lines.append(f"file '{(td/'scene6.png').as_posix()}'");concat.write_text("\n".join(lines))
        music=music_asset_path()
        cmd=["ffmpeg","-y","-hide_banner","-loglevel","error","-f","concat","-safe","0","-i",str(concat),"-stream_loop","-1","-i",str(music),"-vf","scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,zoompan=z='min(zoom+0.00035,1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=120:s=720x1280:fps=30,format=yuv420p","-t","28","-c:v","libx264","-preset","medium","-crf","20","-c:a","aac","-b:a","192k","-af","loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=1.2,afade=t=out:st=26:d=2","-movflags","+faststart","-shortest",str(out)]
        subprocess.run(cmd,check=True)

def upload_cloudinary(path, public_id, date_key):
    timestamp=int(time.time()); folder="invoice-x-pro/representative-daily"
    params={"folder":folder,"public_id":public_id,"timestamp":timestamp,"overwrite":"true"}
    to_sign="&".join(f"{k}={params[k]}" for k in sorted(params))+API_SECRET
    signature=hashlib.sha1(to_sign.encode()).hexdigest()
    with open(path,"rb") as f:
        r=requests.post(f"https://api.cloudinary.com/v1_1/{quote(CLOUD,safe='')}/video/upload",
          data={**params,"api_key":API_KEY,"signature":signature},files={"file":(path.name,f,"video/mp4")},timeout=300)
    if not r.ok: raise RuntimeError(f"Cloudinary upload failed ({r.status_code}): {r.text[:300]}")
    d=r.json()
    if not d.get("secure_url"): raise RuntimeError("Cloudinary did not return a secure video URL")
    return d

def main():
    now=datetime.now(timezone.utc);date_key=now.strftime("%Y-%m-%d");camp=campaign_for_today(now)
    token=auth()
    accepted=accepted_reps(token)
    team=active_team_members(token)
    rep_count=len(accepted)
    team_count=len(team)
    # Merge both eligible populations by UID so each person receives one video.
    combined={uid:profile for uid,profile in accepted}
    for uid,profile in team:
        combined[uid]=profile
    reps=sorted(combined.items(),key=lambda item:(str(item[1].get("fullName","")).lower(),item[0]))
    generated=failed=already=0
    print(f"Found {len(reps)} eligible people: {rep_count} accepted representatives and {team_count} active team members (deduplicated).")
    for uid,profile in reps:
        code=str(profile.get("accountCode") or "").strip().upper()
        if not code:
            failed+=1;print(f"SKIP {uid}: referral code missing");continue
        doc_id=f"{uid}_{date_key}".replace("/","_");doc_path=f"marketingVideos/{doc_id}"
        link=MARKETING_URL+"?ref="+quote(code,safe="")
        existing=get_doc(token,doc_path)
        if existing and existing.get("status")=="succeeded" and existing.get("videoUrl"):
            already+=1;print(f"Already generated: {uid}");continue
        caption=f"{camp[1]}\n\n{camp[2]}\n\nRegister here: {link}\nUse my referral code: {code}\n\n#InvoiceXPro #BusinessGrowth #SmallBusiness #Entrepreneurship"
        now_iso=datetime.now(timezone.utc).isoformat()
        record={"repUid":uid,"repName":str(profile.get("fullName") or profile.get("name") or "Invoice X Pro Representative"),"campaignDate":date_key,"campaignId":camp[0],"headline":camp[1],"script":camp[2],"cta":camp[3],"referralCode":code,"referralLink":link,"caption":caption,"hashtags":"#InvoiceXPro #BusinessGrowth #SmallBusiness #Entrepreneurship","instructions":f"Visit {link}, create your business account and enter referral code {code}.","status":"rendering","provider":"github-actions-ffmpeg-cloudinary","videoUrl":"","renderId":f"{uid}-{date_key}","renderError":"","createdAt":(existing or {}).get("createdAt",now_iso),"updatedAt":now_iso}
        try:
            set_doc(token,doc_path,record)
            with tempfile.TemporaryDirectory() as td:
                mp4=Path(td)/f"Invoice-X-Pro-{code}-{date_key}.mp4"
                render_mp4(mp4,(uid,profile),camp,code,link,date_key)
                cloud=upload_cloudinary(mp4,f"{uid}_{date_key}",date_key)
            record.update({"status":"succeeded","videoUrl":cloud["secure_url"],"cloudinaryPublicId":cloud.get("public_id",""),"durationSeconds":cloud.get("duration",28),"format":"mp4","renderError":"","updatedAt":datetime.now(timezone.utc).isoformat()})
            set_doc(token,doc_path,record);generated+=1;print(f"GENERATED {uid}: {cloud.get('public_id')}")
        except Exception as exc:
            record.update({"status":"failed","renderError":str(exc)[:500],"updatedAt":datetime.now(timezone.utc).isoformat()})
            try:set_doc(token,doc_path,record)
            except Exception:pass
            failed+=1;print(f"FAILED {uid}: {str(exc)[:180]}")
    print(json.dumps({"date":date_key,"eligible":len(reps),"acceptedRepresentatives":rep_count,"activeTeamMembers":team_count,"generated":generated,"alreadyReady":already,"failed":failed}))
    if failed: raise SystemExit(1)

if __name__=="__main__": main()
