'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=+process.env.PORT||3000,DIR=process.env.DATA_DIR||path.join(__dirname,'data');
const ADMIN=process.env.ADMIN_PASSWORD||'',KEY=process.env.API_KEY||'';
const CFG={ip:process.env.SERVER_IP||'slimemc.mangoohost.live',name:process.env.SERVER_NAME||'SLIMEMC',discord:process.env.DISCORD_URL||'',money:process.env.PARA_ADI||'Bakiye',crystal:process.env.KRISTAL_ADI||'Kristal'};
const NAME=/^[A-Za-z0-9_]{3,16}$/,UUID=/^[0-9a-fA-F-]{32,36}$/,EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
fs.mkdirSync(DIR,{recursive:true});
const DB=path.join(DIR,'db.json');let db;
try{db=JSON.parse(fs.readFileSync(DB,'utf8'))}catch{
 let p=[];try{p=JSON.parse(fs.readFileSync(path.join(__dirname,'products.json'),'utf8'))}catch{}
 db={products:p.map((x,i)=>({id:i+1,...x})),orders:[],players:{},sessions:{},accounts:{},announcements:[],n:100,pn:p.length+1};
}
// Backward-compatible migration: preserve every existing product, player, order and session.
db.products??=[];db.orders??=[];db.players??={};db.sessions??={};db.accounts??={};db.announcements??=[];db.n??=100;db.pn??=(db.products.reduce((n,p)=>Math.max(n,+p.id||0),0)+1);
let dirty=0;const save=()=>{const t=DB+'.tmp';fs.writeFileSync(t,JSON.stringify(db));fs.renameSync(t,DB);dirty=0};
const sha=s=>crypto.createHash('sha256').update(String(s)).digest();
const eq=(a,b)=>!!a&&!!b&&crypto.timingSafeEqual(sha(a),sha(b));
const send=(res,c,b,t='application/json')=>{res.writeHead(c,{'Content-Type':t+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(typeof b==='string'?b:JSON.stringify(b))};
const raw=req=>new Promise((ok,no)=>{let s='';req.on('data',d=>{s+=d;if(s.length>200000){no(new Error('big'));req.destroy()}});req.on('end',()=>ok(s))});
const body=async req=>{try{return JSON.parse(await raw(req)||'{}')}catch{return {}}};
const hits=new Map(),captcha=new Map();
const lim=(k,max)=>{const n=Date.now(),a=(hits.get(k)||[]).filter(t=>n-t<60000);a.push(n);hits.set(k,a);return a.length>max};
const str=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
const num=v=>Math.max(0,Math.min(1e9,+v||0));
const codes=new Map(),online=p=>!!p&&Date.now()-p.seen<30000;
const authed=req=>{const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');const s=db.sessions[token];return s&&s.exp>Date.now()?s:null};
const roleOf=s=>{const a=s&&db.accounts[s.email];return a?.role||'user'};
const playerAccount=(player)=>Object.values(db.accounts).find(a=>a.player.toLowerCase()===String(player).toLowerCase());
const passwordHash=(password,salt)=>crypto.scryptSync(password,salt,64).toString('hex');
const newSession=(account,uuid=null)=>{const token=crypto.randomBytes(32).toString('hex');db.sessions[token]={player:account.player,uuid,email:account.email,exp:Date.now()+7*864e5};save();return token};
const safeAccount=a=>({email:a.email,player:a.player,role:a.role||'user',createdAt:a.createdAt,linked:!!a.uuid});
const isApiKey=req=>eq(req.headers['x-api-key'],KEY);
const requireRole=(req,allowed)=>{const s=authed(req);return s&&allowed.includes(roleOf(s))?s:null};
setInterval(()=>{const n=Date.now();let ch=0;
 for(const o of db.orders)if(o.status==='isleniyor'&&n-o.claimed>120000){o.status='belirsiz';o.msg='Sonuç alınamadı, yetkiliye yaz.';ch=1}
 for(const [k,v] of codes)if(v.exp<n)codes.delete(k);
 for(const [k,v] of captcha)if(v.exp<n)captcha.delete(k);
 for(const k in db.sessions)if(db.sessions[k].exp<n){delete db.sessions[k];ch=1}
 for(const [k,v] of hits)if(!v.length||n-v[v.length-1]>60000)hits.delete(k);
 if(ch||dirty)save()},30000);
http.createServer(async(req,res)=>{try{
 const p=new URL(req.url,'http://x').pathname,m=req.method;
 const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
 if(p==='/api/config')return send(res,200,CFG);
 if(p==='/api/products')return send(res,200,db.products.map(({id,name,desc,money,crystal})=>({id,name,desc,money,crystal})));
 if(p==='/api/announcements')return send(res,200,db.announcements.slice(-30).reverse().map(({id,title,message,time})=>({id,title,message,time})));
 if(p==='/api/captcha'&&m==='GET'){
  const id=crypto.randomBytes(12).toString('hex'),a=crypto.randomInt(2,10),b=crypto.randomInt(1,9),op=crypto.randomInt(0,2)?'+':'-';
  const x=op==='+'?a+b:a-b;captcha.set(id,{answer:String(x),exp:Date.now()+180000,ip});
  return send(res,200,{id,question:`${a} ${op} ${b} = ?`});
 }
 if(p==='/api/register'&&m==='POST'){
  if(lim('reg'+ip,8))return send(res,429,{error:'Çok fazla kayıt denemesi. Bir dakika bekle.'});
  const b=await body(req),email=str(b.email,254).toLowerCase(),player=str(b.player,16),password=typeof b.password==='string'?b.password:'';
  const cap=captcha.get(str(b.captchaId,40));captcha.delete(str(b.captchaId,40));
  if(!cap||cap.exp<Date.now()||cap.ip!==ip||cap.answer!==str(b.captchaAnswer,8))return send(res,400,{error:'Doğrulama cevabı yanlış veya süresi dolmuş.'});
  if(!EMAIL.test(email)||email.length>254)return send(res,400,{error:'Geçerli bir e-posta adresi gir.'});
  if(!NAME.test(player))return send(res,400,{error:'Minecraft oyuncu adı 3-16 karakter olmalı; İngilizce harf, sayı ve _ kullan.'});
  if(password.length<8||password.length>128)return send(res,400,{error:'Şifre 8-128 karakter arasında olmalı.'});
  if(db.accounts[email])return send(res,409,{error:'Bu e-posta zaten kayıtlı.'});
  if(playerAccount(player))return send(res,409,{error:'Bu Minecraft oyuncu adı başka bir hesaba bağlı.'});
  const salt=crypto.randomBytes(16).toString('hex');
  const account={email,player,salt,hash:passwordHash(password,salt),role:'user',uuid:null,createdAt:Date.now()};
  db.accounts[email]=account;const token=newSession(account);return send(res,201,{ok:true,token,player,role:account.role});
 }
 if(p==='/api/account/login'&&m==='POST'){
  if(lim('acctlogin'+ip,12))return send(res,429,{error:'Çok fazla giriş denemesi. Bir dakika bekle.'});
  const b=await body(req),email=str(b.email,254).toLowerCase(),password=typeof b.password==='string'?b.password:'';
  const a=db.accounts[email];if(!a||password.length>128||!eq(passwordHash(password,a.salt),a.hash))return send(res,401,{error:'E-posta veya şifre hatalı.'});
  return send(res,200,{ok:true,token:newSession(a),player:a.player,role:a.role||'user'});
 }
 if(p==='/api/logout'&&m==='POST'){const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');delete db.sessions[token];save();return send(res,200,{ok:true})}
 if(p==='/api/me'){
  const s=authed(req);if(!s)return send(res,401,{error:'giris'});
  const pl=db.players[s.player.toLowerCase()]||{},a=s.email?db.accounts[s.email]:null;
  return send(res,200,{player:s.player,email:s.email||'',role:roleOf(s),linked:!!a?.uuid,online:online(pl),bal:pl.bal||0,cry:pl.cry||0,extra:pl.extra||{},orders:db.orders.filter(o=>o.player===s.player).slice(-10).reverse().map(({id,product,money,crystal,status,msg,time})=>({id,product,money,crystal,status,msg,time}))});
 }
 if(p==='/api/order'&&m==='POST'){
  const s=authed(req);if(!s)return send(res,401,{error:'Önce giriş yapmalısın.'});
  if(lim('o'+s.player,6))return send(res,429,{error:'Çok hızlısın, biraz bekle.'});
  const ob=await body(req),pr=db.products.find(x=>x.id===+ob.product),pl=db.players[s.player.toLowerCase()];
  if(!pr)return send(res,400,{error:'Ürün bulunamadı.'});
  if(!online(pl))return send(res,400,{error:'Satın almak için oyunda olmalısın.'});
  if(db.orders.some(o=>o.player===s.player&&(o.status==='bekliyor'||o.status==='isleniyor')))return send(res,400,{error:'Önceki siparişin işleniyor, bekle.'});
  if((pl.bal||0)<pr.money)return send(res,400,{error:'Yetersiz '+CFG.money.toLowerCase()+'.'});
  if((pl.cry||0)<pr.crystal)return send(res,400,{error:'Yetersiz '+CFG.crystal.toLowerCase()+'.'});
  const o={id:db.n++,product:pr.name,money:pr.money,crystal:pr.crystal,player:s.player,uuid:s.uuid,command:pr.command,status:'bekliyor',msg:'',time:Date.now()};
  db.orders.push(o);save();return send(res,200,{ok:true,id:o.id});
 }
 // Paper plugin: bind the website account to the authenticated Minecraft UUID on first login.
 if(p==='/api/minecraft/login'&&m==='POST'){
  if(!isApiKey(req))return send(res,401,{error:'key'});
  const b=await body(req),uuid=str(b.uuid,36),username=str(b.username,16),email=str(b.email,254).toLowerCase(),password=typeof b.password==='string'?b.password:'';
  if(!UUID.test(uuid)||!NAME.test(username)||!EMAIL.test(email)||password.length<8||password.length>128)return send(res,400,{error:'bad'});
  const a=db.accounts[email];if(!a||a.player.toLowerCase()!==username.toLowerCase()||!eq(passwordHash(password,a.salt),a.hash))return send(res,401,{error:'credentials'});
  const owner=playerAccount(username);if(owner!==a)return send(res,409,{error:'player'});
  if(a.uuid&&a.uuid.toLowerCase()!==uuid.toLowerCase())return send(res,409,{error:'uuid'});
  const other=Object.values(db.accounts).find(x=>x!==a&&x.uuid&&x.uuid.toLowerCase()===uuid.toLowerCase());if(other)return send(res,409,{error:'linked'});
  a.uuid=uuid;a.lastLogin=Date.now();save();return send(res,200,{ok:true});
 }
 if(p==='/api/minecraft/session'&&m==='POST'){
  if(!isApiKey(req))return send(res,401,{error:'key'});
  const b=await body(req),uuid=str(b.uuid,36),username=str(b.username,16),a=playerAccount(username);
  return send(res,a&&UUID.test(uuid)&&a.uuid&&a.uuid.toLowerCase()===uuid.toLowerCase()?200:401,{ok:!!(a&&a.uuid&&a.uuid.toLowerCase()===uuid.toLowerCase())});
 }
 if(p.startsWith('/api/plugin/')){
  if(!isApiKey(req))return send(res,401,{error:'key'});
  if(p==='/api/plugin/stats'&&m==='POST'){
   for(const line of (await raw(req)).split('\n')){const f=line.split('|');if(f.length<4||!NAME.test(f[0]))continue;
    const extra={};(f[4]||'').split('\t').forEach(kv=>{const i=kv.indexOf('=');if(i>0)extra[kv.slice(0,i).slice(0,30)]=kv.slice(i+1).slice(0,60)});
    db.players[f[0].toLowerCase()]={name:f[0],uuid:f[1],bal:num(f[2]),cry:num(f[3]),extra,seen:Date.now()}}
   dirty=1;return send(res,200,{ok:true})}
  if(p==='/api/plugin/pending')return send(res,200,db.orders.filter(o=>o.status==='bekliyor'&&NAME.test(o.player))
   .map(o=>[o.id,o.player,o.uuid,o.money,o.crystal,o.command.split('%oyuncu%').join(o.player)].join('|')).join('\n'),'text/plain');
  if(p==='/api/plugin/claim'&&m==='POST'){const cb=await body(req),o=db.orders.find(o=>o.id===+cb.id);
   if(!o||o.status!=='bekliyor')return send(res,409,'no','text/plain');o.status='isleniyor';o.claimed=Date.now();save();return send(res,200,'ok','text/plain')}
  if(p==='/api/plugin/result'&&m==='POST'){const b=await body(req),o=db.orders.find(o=>o.id===+b.id);
   if(o&&o.status==='isleniyor'){o.status=b.ok?'verildi':'basarisiz';o.msg=str(b.msg,120);save()}return send(res,200,{ok:true})}
 }
 if(p.startsWith('/api/admin/')){
  if(!ADMIN||!eq(req.headers['x-admin'],ADMIN))return send(res,401,{error:'Şifre yanlış.'});
  if(p==='/api/admin/data')return send(res,200,{products:db.products,orders:db.orders.slice(-200).reverse(),accounts:Object.values(db.accounts).map(safeAccount),announcements:db.announcements.slice(-100).reverse()});
  const b=await body(req);
  if(p==='/api/admin/product'&&m==='POST')return addProduct(b,res);
  if(p==='/api/admin/product/delete'&&m==='POST'){db.products=db.products.filter(x=>x.id!==+b.id);save();return send(res,200,{ok:true})}
  if(p==='/api/admin/role'&&m==='POST'){
   const a=playerAccount(str(b.player,16)),role=str(b.role,24);
   if(!a||!['user','owner','announcement','shop'].includes(role))return send(res,400,{error:'Oyuncu veya rol geçersiz.'});
   a.role=role;save();return send(res,200,{ok:true});
  }
  if(p==='/api/admin/announcement'&&m==='POST')return addAnnouncement(b,res);
  if(p==='/api/admin/announcement/delete'&&m==='POST'){db.announcements=db.announcements.filter(x=>x.id!==+b.id);save();return send(res,200,{ok:true})}
 }
 // Role-scoped manager endpoints; each capability is independent.
 if(p.startsWith('/api/manager/')){
  const s=authed(req);if(!s)return send(res,401,{error:'Önce giriş yap.'});const role=roleOf(s),b=await body(req);
  if(p==='/api/manager/announcement'&&m==='POST'){
   if(!['owner','announcement'].includes(role))return send(res,403,{error:'Duyuru yetkin yok.'});return addAnnouncement(b,res);
  }
  if(p==='/api/manager/announcement/delete'&&m==='POST'){
   if(!['owner','announcement'].includes(role))return send(res,403,{error:'Duyuru yetkin yok.'});db.announcements=db.announcements.filter(x=>x.id!==+b.id);save();return send(res,200,{ok:true});
  }
  if(p==='/api/manager/product'&&m==='POST'){
   if(!['owner','shop'].includes(role))return send(res,403,{error:'Mağaza yönetme yetkin yok.'});return addProduct(b,res);
  }
  if(p==='/api/manager/product/delete'&&m==='POST'){
   if(!['owner','shop'].includes(role))return send(res,403,{error:'Mağaza yönetme yetkin yok.'});db.products=db.products.filter(x=>x.id!==+b.id);save();return send(res,200,{ok:true});
  }
 }
 const f={'/':'index.html','/register':'index.html','/admin':'admin.html'}[p];
 if(f)return send(res,200,fs.readFileSync(path.join(__dirname,'public',f),'utf8'),'text/html');
 send(res,404,{error:'yok'});
}catch(e){console.error('request failed:',e.message);send(res,500,{error:'Sunucu hatası.'})}}).listen(PORT,()=>console.log('port',PORT));
function addProduct(b,res){
 const name=str(b.name,40),cmd=str(b.command,300).replace(/^\/+/,'' );
 if(!name||!cmd||/[\r\n|]/.test(cmd))return send(res,400,{error:'İsim ve komut gerekli ("|" ve satır sonu olamaz).'});
 db.products.push({id:db.pn++,name,desc:str(b.desc,200),money:num(b.money),crystal:num(b.crystal),command:cmd});save();return send(res,200,{ok:true});
}
function addAnnouncement(b,res){
 const title=str(b.title,70),message=str(b.message,1000);
 if(!title||!message)return send(res,400,{error:'Duyuru başlığı ve metni gerekli.'});
 db.announcements.push({id:db.n++,title,message,time:Date.now()});save();return send(res,200,{ok:true});
}
