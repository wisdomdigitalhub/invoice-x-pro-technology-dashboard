#!/usr/bin/env python3
"""Render one personalised daily Invoice X Pro MP4 per accepted representative."""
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
def accepted_reps(token):
    q={"structuredQuery":{"from":[{"collectionId":"users"}],"where":{"compositeFilter":{"op":"AND","filters":[
      {"fieldFilter":{"field":{"fieldPath":"role"},"op":"EQUAL","value":{"stringValue":"rep"}}},
      {"fieldFilter":{"field":{"fieldPath":"status"},"op":"EQUAL","value":{"stringValue":"accepted"}}}
    ]}},"limit":500}}
    r=requests.post(BASE+":runQuery",headers=headers(token),json=q,timeout=45);r.raise_for_status()
    out=[]
    for row in r.json():
        d=row.get("document")
        if d: out.append((d["name"].split("/")[-1],{k:decode(v) for k,v in d.get("fields",{}).items()}))
    return out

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

def make_scene(path, eyebrow, title, body, code, link, scene_no, seed):
    im=Image.new("RGB",(720,1280)); pix=im.load()
    # navy-to-blue gradient
    for y in range(1280):
        for x in range(720):
            t=(x/720+y/1280)/2
            pix[x,y]=(int(5+10*t),int(16+23*t),int(34+39*t))
    d=ImageDraw.Draw(im,"RGBA"); rng=random.Random(seed+scene_no)
    for i in range(38):
        x=rng.randrange(25,695);y=rng.randrange(80,1200);r=rng.randrange(2,7)
        d.ellipse((x-r,y-r,x+r,y+r),fill=(229,194,122,rng.randrange(30,90)))
    d.rounded_rectangle((28,28,692,1252),radius=30,outline=(229,194,122,190),width=3)
    d.text((360,88),"INVOICE X PRO",font=font(28,True),fill=(229,194,122,255),anchor="mm")
    d.text((360,126),"SMART BUSINESS. BETTER MANAGEMENT.",font=font(13,True),fill=(190,205,225,255),anchor="mm")
    d.rounded_rectangle((72,190,648,196),radius=3,fill=(229,194,122,180))
    draw_center(d,eyebrow.upper(),255,font(20,True),(229,194,122,255),600,12)
    y=390
    y=draw_center(d,title, y,font(48,True),(248,250,255,255),590,14)+25
    draw_center(d,body,y,font(25),(190,205,225,255),550,14)
    if code and scene_no != 5:
        d.rounded_rectangle((85,900,635,1035),radius=20,fill=(255,255,255,18),outline=(229,194,122,190),width=2)
        d.text((360,938),"MY PERSONAL REFERRAL CODE",font=font(17,True),fill=(229,194,122,255),anchor="mm")
        d.text((360,990),code,font=font(42,True),fill=(255,255,255,255),anchor="mm")
    if scene_no==6:
        d.rounded_rectangle((70,1060,650,1150),radius=16,fill=(229,194,122,35),outline=(229,194,122,160),width=2)
        d.text((360,1087),"REGISTER WITH MY PERSONAL LINK",font=font(15,True),fill=(229,194,122,255),anchor="mm")
        short=link.replace("https://","")
        draw_center(d,short,1115,font(13,True),(255,255,255,255),540,4)
    d.line((110,1180,610,1180),fill=(229,194,122,180),width=2)
    d.text((360,1210),f"INVOICE X PRO TECHNOLOGY  •  {scene_no+1} / 7",font=font(13),fill=(190,205,225,255),anchor="mm")
    im.save(path)

def make_music(path, seed, seconds=28):
    random.seed(seed); rate=44100; frames=int(rate*seconds)
    # Original soft corporate instrumental: arpeggiated C/G/Am/F progression.
    chords=[[261.63,329.63,392.00],[196.00,246.94,392.00],[220.00,261.63,329.63],[174.61,220.00,349.23]]
    with wave.open(str(path),"wb") as w:
        w.setnchannels(2);w.setsampwidth(2);w.setframerate(rate)
        buf=bytearray()
        for n in range(frames):
            t=n/rate; chord=chords[int(t/7)%4]; beat=t%0.5
            env=min(1,beat/0.025)*max(0,min(1,(0.48-beat)/0.12))
            sample=0.0
            for j,hz in enumerate(chord):
                sample += math.sin(2*math.pi*hz*t + j*.17)*(.045 if j==0 else .027)*env
            sample += math.sin(2*math.pi*65.4*t)*.025
            sample=max(-.8,min(.8,sample)); val=int(sample*32767)
            buf.extend(val.to_bytes(2,"little",signed=True));buf.extend(val.to_bytes(2,"little",signed=True))
            if len(buf)>=65536:w.writeframesraw(buf);buf.clear()
        if buf:w.writeframesraw(buf)

def render_mp4(out, rep, campaign, code, link, date_key):
    uid=rep[0]; profile=rep[1]; name=str(profile.get("fullName") or profile.get("name") or "Invoice X Pro Representative").strip()
    seed=int(hashlib.sha256((uid+date_key+code).encode()).hexdigest()[:8],16)
    headline,script,cta=campaign[1],campaign[2],campaign[3]
    scenes=[
      ("THE SMARTER WAY TO WORK","GROW YOUR BUSINESS", "Make every business day more organised, professional and productive."),
      ("LESS PAPERWORK. MORE PROGRESS.","YOUR TIME IS VALUABLE","Move beyond scattered notes and repetitive paperwork. Bring everyday business tasks into one organised place."),
      ("MEET YOUR BUSINESS PARTNER","INVOICE X PRO","A smarter digital experience for invoicing, receipts and business management."),
      ("TOOLS THAT WORK WITH YOU","WORK SMARTER EVERY DAY",script),
      ("YOUR OFFICIAL REPRESENTATIVE",name,"Your Invoice X Pro representative. Here to help you get started."),
      ("YOUR PERSONAL REFERRAL CODE",code,"Register through my personal link and enter this code to connect your account with me."),
      ("TAKE THE NEXT STEP",headline,cta)
    ]
    with tempfile.TemporaryDirectory() as td:
        td=Path(td); concat=td/"scenes.txt"
        lines=[]
        for i,(ey,title,body) in enumerate(scenes):
            p=td/f"scene{i}.png";make_scene(p,ey,title,body,code if i in (4,5,6) else "",link,i,seed);lines += [f"file '{p.as_posix()}'", "duration 4"]
        lines.append(f"file '{(td/'scene6.png').as_posix()}'");concat.write_text("\n".join(lines))
        music=td/"music.wav";make_music(music,seed)
        cmd=["ffmpeg","-y","-hide_banner","-loglevel","error","-f","concat","-safe","0","-i",str(concat),"-i",str(music),"-vf","scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,zoompan=z='min(zoom+0.00035,1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=120:s=720x1280:fps=30,format=yuv420p","-t","28","-c:v","libx264","-preset","veryfast","-crf","24","-c:a","aac","-b:a","128k","-movflags","+faststart","-shortest",str(out)]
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
    token=auth(); reps=accepted_reps(token); generated=failed=already=0
    print(f"Found {len(reps)} accepted representatives for {date_key}.")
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
    print(json.dumps({"date":date_key,"accepted":len(reps),"generated":generated,"alreadyReady":already,"failed":failed}))
    if failed: raise SystemExit(1)

if __name__=="__main__": main()
