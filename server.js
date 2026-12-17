// QR + konum yoklama. Çalıştır:  ADMIN_KEY, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN tanımlayıp: node server.js  (Node 18+)
const http = require('http'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const ADMIN = process.env.ADMIN_KEY;
if (!ADMIN) { console.error('ADMIN_KEY tanımlayın.'); process.exit(1); }
const RURL = process.env.UPSTASH_REDIS_REST_URL, RTOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
if (!RURL || !RTOKEN) { console.error('Upstash URL ve TOKEN tanımlayın.'); process.exit(1); }
const SECRET = crypto.randomBytes(32), STEP = 20000, OPEN = 4 * 3600000;
async function redis(...cmd) {
  const r = await fetch(RURL, { method: 'POST', headers: { authorization: 'Bearer ' + RTOKEN }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(8000) });
  const j = await r.json();
  if (!r.ok || j.error) throw Error('Veritabanı: ' + (j.error || r.status));
  return j.result;
}
const session = async id => JSON.parse(await redis('GET', 's:' + id));
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex').slice(0, 24);
const slot = () => Math.floor(Date.now() / STEP);

function distance(a, b, c, d) { // Haversine, metre
  const r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

const page = (title, body) => `<!doctype html><html lang="tr"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>
:root{--bg:#eef3f0;--fg:#14261f;--card:#fff;--acc:#17664a;--line:#c8d6cf;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--bg:#0f1a16;--fg:#e4efe9;--card:#182822;--acc:#3fa57d;--line:#2d443a}}
body{margin:0;padding:20px;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
main{max-width:760px;margin:auto}input,button,select{font:inherit;width:100%;box-sizing:border-box;padding:12px;margin:5px 0;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--fg)}
button{background:var(--acc);color:#fff;border:0;cursor:pointer}button:disabled{opacity:.5}
#qr{background:#fff;padding:16px;width:max-content;margin:16px auto}#msg{font-weight:600}
.t{overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid var(--line);text-align:left}a{color:var(--acc)}
</style><main><h1>${title}</h1>${body}</main></html>`;

const teacher = page('Yoklama paneli', `
<input id="key" type="password" placeholder="Yönetici şifresi">
<input id="name" placeholder="Ders adı">
<input id="radius" type="number" value="50" min="10" aria-label="İzin verilen yarıçap (metre)">
<button id="start">Konumumu al ve yoklamayı başlat</button>
<button id="old">Geçmiş dersleri göster</button><select id="past" hidden></select>
<p id="msg"></p><div id="qr" hidden></div><p id="count"></p>
<button id="csv" hidden>CSV indir</button><div class="t"><table id="list"></table></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
<script>
const $=i=>document.getElementById(i);let sid,rows=[],timer;
const api=async(u,b)=>{const r=await fetch(u,{method:b?'POST':'GET',headers:{'x-key':encodeURIComponent($('key').value),'content-type':'application/json'},body:b&&JSON.stringify(b)});const j=await r.json();if(!r.ok)throw Error(j.error);return j};
$('start').onclick=()=>{$('msg').textContent='Konum alınıyor…';
navigator.geolocation.getCurrentPosition(async p=>{try{
 const c=p.coords;sid=(await api('/api/session',{name:$('name').value,radius:+$('radius').value,lat:c.latitude,lon:c.longitude})).id;
 $('msg').textContent='Yoklama açık. Konum hassasiyeti: ±'+Math.round(c.accuracy)+' m';
 $('qr').hidden=$('csv').hidden=false;clearInterval(timer);tick();timer=setInterval(tick,5000);
}catch(e){$('msg').textContent=e.message}},e=>$('msg').textContent='Konum alınamadı: '+e.message,{enableHighAccuracy:true,timeout:20000})};
let last;
async function tick(){try{const d=await api('/api/live?s='+sid);
 $('qr').hidden=!d.open;if(d.open&&d.token!==last){last=d.token;$('qr').innerHTML='';new QRCode($('qr'),{text:location.origin+'/k?s='+sid+'&t='+d.token,width:280,height:280})}
 rows=d.rows;$('count').textContent=rows.length+' kişi katıldı';
 const t=$('list');t.innerHTML='';
 for(const r of rows){const tr=t.insertRow();for(const v of [r.no,r.name,new Date(r.time).toLocaleTimeString('tr'),r.distance+' m (±'+r.accuracy+')'])tr.insertCell().textContent=v;
  const a=document.createElement('a');a.href='https://www.google.com/maps?q='+r.lat+','+r.lon;a.target='_blank';a.textContent='Haritada gör';tr.insertCell().append(a)}
}catch(e){$('msg').textContent=e.message}}
$('old').onclick=async()=>{try{const l=await api('/api/sessions'),p=$('past');p.innerHTML='';p.add(new Option('Ders seçin',''));
 for(const x of l)p.add(new Option(x.name+' – '+new Date(x.created).toLocaleString('tr'),x.id));p.hidden=false}catch(e){$('msg').textContent=e.message}};
$('past').onchange=()=>{if(!$('past').value)return;sid=$('past').value;last=null;$('csv').hidden=false;$('msg').textContent='';clearInterval(timer);tick();timer=setInterval(tick,5000)};
$('csv').onclick=()=>{const q=v=>'"'+String(v).replace(/^[=+@-](?!\\d)/,"'$&").replace(/"/g,'""')+'"';
 const out=[['No','Ad Soyad','Zaman','Mesafe (m)','Hassasiyet (m)','Enlem','Boylam'],...rows.map(r=>[r.no,r.name,new Date(r.time).toLocaleString('tr'),r.distance,r.accuracy,r.lat,r.lon])].map(x=>x.map(q).join(';')).join('\\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\\ufeff'+out],{type:'text/csv'}));a.download='yoklama.csv';a.click()};
</script>`);

const student = page('Derse katıl', `
<input id="no" placeholder="Öğrenci numarası" inputmode="numeric">
<input id="name" placeholder="Ad soyad">
<p>Gönderdiğinizde konumunuz alınır ve ders sorumlusuna kaydedilir.</p>
<button id="go" disabled>Yoklamaya katıl</button><p id="msg"></p>
<script>
const $=i=>document.getElementById(i),q=new URLSearchParams(location.search);let ticket;
let dev;try{dev=localStorage.dev||(localStorage.dev=Math.random().toString(36).slice(2)+Date.now())}catch{dev=''}
fetch('/api/ticket?s='+q.get('s')+'&t='+q.get('t')).then(r=>r.json()).then(j=>{if(j.error)return $('msg').textContent=j.error;ticket=j.ticket;$('go').disabled=false});
$('go').onclick=()=>{$('go').disabled=true;$('msg').textContent='Konum alınıyor…';
const fail=m=>{$('msg').textContent=m;$('go').disabled=false};
navigator.geolocation.getCurrentPosition(async p=>{const c=p.coords;try{
 const r=await fetch('/api/join',{method:'POST',body:JSON.stringify({ticket,dev,no:$('no').value,name:$('name').value,lat:c.latitude,lon:c.longitude,accuracy:c.accuracy})});
 const j=await r.json();if(!r.ok)return fail(j.error);$('msg').textContent='Yoklamanız alındı ('+j.distance+' m).'
}catch{fail('Bağlantı hatası, tekrar deneyin.')}},()=>fail('Konum izni verin ve tekrar deneyin.'),{enableHighAccuracy:true,timeout:20000,maximumAge:0})};
</script>`);

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  const send = (code, data, type = 'application/json') => {
    res.writeHead(code, { 'content-type': type + '; charset=utf-8' });
    res.end(typeof data === 'string' ? data : JSON.stringify(data));
  };
  const bad = (m, c = 400) => send(c, { error: m });
  try {
    if (p === '/') return send(200, teacher, 'text/html');
    if (p === '/k') return send(200, student, 'text/html');
    let body = '';
    for await (const x of req) { body += x; if (body.length > 5000) return bad('İstek çok büyük'); }
    const b = body ? JSON.parse(body) : {};
    const admin = req.headers['x-key'] === encodeURIComponent(ADMIN);
    if (p === '/api/session' && req.method === 'POST') {
      if (!admin) return bad('Şifre yanlış', 401);
      const id = crypto.randomBytes(6).toString('hex'), created = Date.now();
      await redis('SET', 's:' + id, JSON.stringify({ name: String(b.name || 'Ders').slice(0, 80), lat: +b.lat, lon: +b.lon, radius: Math.max(10, +b.radius || 50), created }));
      await redis('ZADD', 'sessions', created, id);
      return send(200, { id });
    }
    if (p === '/api/sessions') {
      if (!admin) return bad('Şifre yanlış', 401);
      const ids = await redis('ZREVRANGE', 'sessions', 0, 49);
      const all = ids.length ? await redis('MGET', ...ids.map(i => 's:' + i)) : [];
      return send(200, all.map((x, i) => ({ id: ids[i], ...JSON.parse(x) })));
    }
    if (p === '/api/live') {
      if (!admin) return bad('Şifre yanlış', 401);
      const id = url.searchParams.get('s'), s = await session(id);
      if (!s) return bad('Ders bulunamadı', 404);
      const n = slot(), rows = (await redis('HVALS', 'r:' + id)).map(x => JSON.parse(x)).sort((a, b) => a.time - b.time);
      return send(200, { token: n + '.' + sign(id + n), open: Date.now() - s.created < OPEN, rows });
    }
    if (p === '/api/ticket') {
      const id = url.searchParams.get('s'), [n, sig] = String(url.searchParams.get('t')).split('.');
      if (sig !== sign(id + n) || slot() - n > 2) return bad('QR kodun süresi doldu, tekrar okutun.');
      const data = id + '.' + (Date.now() + 180000);
      return send(200, { ticket: data + '.' + sign('T' + data) });
    }
    if (p === '/api/join' && req.method === 'POST') {
      const [id, exp, sig] = String(b.ticket).split('.');
      if (sig !== sign('T' + id + '.' + exp) || Date.now() > +exp) return bad('Süre doldu, QR kodu tekrar okutun.');
      const s = await session(id);
      if (!s || Date.now() - s.created >= OPEN) return bad('Bu yoklama kapanmış.');
      const no = String(b.no || '').trim().slice(0, 20), name = String(b.name || '').trim().slice(0, 60);
      if (!no || !name) return bad('Numara ve ad soyad gerekli.');
      const { lat, lon, accuracy } = b;
      if (![lat, lon, accuracy].every(Number.isFinite)) return bad('Konum okunamadı.');
      if (accuracy > 150) return bad('Konum hassasiyeti düşük. Wi-Fi ve GPS açıp tekrar deneyin.');
      const d = Math.round(distance(s.lat, s.lon, lat, lon));
      if (d - Math.min(accuracy, 50) > s.radius) return bad(`Sınıftan uzaktasınız (${d} m).`);
      const dev = String(b.dev || '').slice(0, 60);
      if (dev && !(await redis('SADD', 'd:' + id, dev))) return bad('Bu cihazdan zaten katılım yapıldı.');
      const row = { no, name, lat, lon, accuracy: Math.round(accuracy), distance: d, time: Date.now() };
      if (!(await redis('HSETNX', 'r:' + id, no, JSON.stringify(row)))) {
        if (dev) await redis('SREM', 'd:' + id, dev);
        return bad('Bu numara zaten kayıtlı.');
      }
      return send(200, { distance: d });
    }
    bad('Bulunamadı', 404);
  } catch (e) { console.error(e.message); bad('İşlem yapılamadı, tekrar deneyin.', 500); }
}).listen(PORT, () => console.log('http://localhost:' + PORT));
