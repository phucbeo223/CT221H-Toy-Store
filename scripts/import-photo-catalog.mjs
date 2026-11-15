// Danh mục ảnh đồ chơi thật cho Toyjoy.
//   node scripts/import-photo-catalog.mjs               → lấy dữ liệu công khai + tải ảnh, ghi data/photo-catalog.json, nạp vào CSDL
//   node scripts/import-photo-catalog.mjs --fetch-only  → chỉ lấy dữ liệu + tải ảnh (không cần CSDL)
//   node scripts/import-photo-catalog.mjs --from-cache  → nạp vào CSDL từ data/photo-catalog.json (Docker dùng cách này)
// Chỉ dùng thông tin công khai (tên, giá, ảnh, thương hiệu, độ tuổi); mô tả được viết lại cho bản demo.
// Sản phẩm đã có trong cache được giữ nguyên SKU và ảnh, chỉ bổ sung thêm cho đủ số lượng.
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import {pool,transaction} from '../server/db.mjs';

const groups=[
 {category:'Thú bông',handle:'thu-bong',count:22,maxPerBrand:6,art:'bear',age:3,description:'Thú nhồi bông để ôm, trang trí góc ngủ hoặc làm quà sinh nhật. Một người bạn mềm mại cho những câu chuyện và trò chơi đóng vai.',prefer:/gấu|bear|teddy|pooh/i,exclude:/máy nuôi|quả trứng|túi mù|blind|móc khóa/i},
 {category:'Búp bê',handle:'bup-be',count:20,maxPerBrand:5,art:'bear',age:3,description:'Búp bê dành cho trò chơi nhập vai, kể chuyện và xây dựng thế giới nhân vật. Có thể phối hợp với bộ sưu tập búp bê của bé để sáng tạo những cuộc phiêu lưu mới.',exclude:/phụ kiện|giày|trang phục|xe cắm trại|túi mù|blind/i},
 {category:'LEGO',handle:'lego',count:26,art:'blocks',age:6,description:'Bộ LEGO lắp ráp để khám phá mô hình, ghép các chi tiết theo hướng dẫn và sáng tạo cách chơi riêng. Phù hợp với sở thích xây dựng, kể chuyện và sưu tầm mô hình.',exclude:/minifigures|botanicals|editions|icons|art |architecture/i},
 {category:'Rubik',host:'https://speedcubeshop.com',handle:'3x3-speed-cubes',count:12,maxPerBrand:3,art:'puzzle',age:8,description:'Khối Rubik 3x3 để luyện xoay tầng, nhận diện màu sắc và ghi nhớ trình tự giải. Có thể dùng cho việc học giải khối lập phương hoặc luyện kỹ năng speedcubing.',prefer:/QiYi Warrior|YJ MGC|GAN|Tornado|RS3|WeiLong/i,exclude:/calendar|spooky|frozen|autograph|blind|keychain|bundle|pack/i},
 {category:'Cờ & board game',handle:'board-game',count:18,maxPerBrand:5,art:'puzzle',age:6,description:'Trò chơi bàn dành cho những buổi chơi cùng bạn bè hoặc gia đình. Làm quen luật chơi, chờ lượt, cân nhắc lựa chọn và tương tác trực tiếp với người chơi khác.',prefer:/cờ vua|chess|cờ tỷ phú|domino|uno/i},
 {category:'Xe & mô hình',handle:'xe-dieu-khien-tu-xa',count:22,maxPerBrand:10,art:'car',age:6,description:'Xe đồ chơi điều khiển từ xa dành cho người yêu các phương tiện và mô hình ô tô. Có thể tạo đường chạy, thử điều khiển và trưng bày trong bộ sưu tập xe.'},
 {category:'Sáng tạo',handle:'do-choi-sang-tao',count:20,maxPerBrand:5,art:'puzzle',age:3,description:'Bộ đồ chơi sáng tạo để thử phối màu, tạo hình và thể hiện ý tưởng bằng đôi tay. Phù hợp cho các buổi chơi thủ công, kể chuyện và khám phá hình dạng.',exclude:/combo|ngẫu nhiên|lắp ráp bó hoa|túi mù|blind/i},
 {category:'Giáo dục',handle:'do-choi-giao-duc',count:20,maxPerBrand:6,art:'robot',age:3,description:'Đồ chơi học qua trải nghiệm, hỗ trợ bé khám phá hình khối, chữ, số, âm thanh hoặc những hoạt động thường ngày. Chơi cùng người lớn để đặt câu hỏi và thử những cách chơi mới.',exclude:/xe tập đi|combo/i}
];
const TOTAL=groups.reduce((s,g)=>s+g.count,0);

// Câu chủ đề lấy từ từ khóa trong tên, giúp tìm kiếm ngữ nghĩa phân biệt từng sản phẩm.
const THEMES=[
 [/khủng long|dino|t-rex|jurassic/i,'Chủ đề khủng long và thế giới tiền sử.'],
 [/máy bay|trực thăng|sân bay|airport|phi cơ/i,'Chủ đề máy bay và sân bay.'],
 [/tàu hỏa|đoàn tàu|train/i,'Chủ đề tàu hỏa.'],
 [/cứu hỏa|fire/i,'Chủ đề lính cứu hỏa và cứu hộ.'],
 [/cảnh sát|police/i,'Chủ đề cảnh sát bảo vệ thành phố.'],
 [/siêu xe|ferrari|porsche|lamborghini|bmw|mercedes|bugatti|mclaren|audi|xe đua|f1/i,'Mô hình siêu xe, xe đua tốc độ.'],
 [/vũ trụ|tên lửa|phi hành|space|nasa|hành tinh/i,'Chủ đề vũ trụ và khám phá không gian.'],
 [/công chúa|princess|frozen|elsa|anna|nàng tiên|tiên cá/i,'Chủ đề công chúa và cổ tích.'],
 [/marvel|spider|người nhện|batman|avengers|iron man|hulk|siêu anh hùng/i,'Chủ đề siêu anh hùng.'],
 [/nấu ăn|nhà bếp|làm bánh|tiệm bánh|kem|bếp/i,'Đóng vai nấu ăn, làm bánh và bán hàng.'],
 [/bác sĩ|y tá|bệnh viện|thú y/i,'Đóng vai bác sĩ, chăm sóc người và thú cưng.'],
 [/âm nhạc|đàn|piano|trống|nhạc|hát/i,'Có âm thanh, giúp bé làm quen âm nhạc.'],
 [/chữ cái|con số|đếm|toán|alphabet|abc|tiếng anh/i,'Giúp bé làm quen chữ cái và con số.'],
 [/slime|chất nhờn|bột nặn|đất nặn|cát/i,'Chơi nhào nặn, cảm nhận chất liệu mềm.'],
 [/vẽ|tô màu|màu nước|bút|sticker|hình dán/i,'Vẽ, tô màu và trang trí theo ý thích.'],
 [/kỳ lân|unicorn|ngựa/i,'Chủ đề ngựa và kỳ lân.'],
 [/robot/i,'Chủ đề robot và công nghệ.'],
 [/nhà|lâu đài|biệt thự|cửa hàng|siêu thị/i,'Dựng ngôi nhà, cửa hàng hoặc lâu đài để chơi đóng vai.'],
 [/gấu|mèo|chó|cún|thỏ|vịt|cá|heo|voi|khỉ|cáo|sư tử|động vật|thú cưng/i,'Hình các con vật đáng yêu.'],
 [/điều khiển|r\/c|\brc\b/i,'Điều khiển từ xa bằng tay cầm.'],
 [/cờ vua|chess/i,'Bộ cờ vua cho hai người, tập suy nghĩ chiến lược và tính nước đi.'],
 [/xếp hình|ghép hình|puzzle|khối/i,'Ghép hình, xếp khối rèn tư duy không gian.']
];
const clean=html=>String(html||'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&rsquo;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
function ageOf(title,body){
  const text=title+' '+body;
  if(/\b(\d{1,2})\s*tháng\s*(?:tuổi)?\s*(?:\+|trở lên)/i.test(text))return 0;
  const m=text.match(/(?:độ tuổi|lứa tuổi|tuổi)\s*(?:phù hợp|khuyến nghị)?\s*[:\-–]?\s*(?:từ\s*)?(\d{1,2})\s*(?:\+|tuổi|trở lên)/i)
    ||text.match(/(?:dành cho|cho)\s*(?:trẻ|bé|các bé|trẻ em)?\s*(?:em)?\s*từ\s*(\d{1,2})\s*tuổi/i)
    ||text.match(/\b(\d{1,2})\s*\+\s*(?:tuổi|years)?/i);
  if(!m)return null;const n=Number(m[1]);return n>=0&&n<=18?n:null;
}
// Thương hiệu: cụm chữ in hoa cuối cùng trong tên (bỏ mã sản phẩm có chữ số), ví dụ "LEGO TECHNIC", "PEEK A BOO".
function brandOf(title){
  const tokens=title.replace(/\([^)]*\)/g,' ').split(/\s+/).filter(Boolean);let best=[],cur=[];
  for(const t of tokens){
    const upper=/^[\p{Lu}&.'-]+$/u.test(t)&&!/\d/.test(t);
    if(upper)cur.push(t);else{if(cur.join('').length>=3)best=cur;cur=[];}
  }
  if(cur.join('').length>=3)best=cur;
  // Bỏ mã nội bộ dạng RTxxxx và tên mẫu xe đứng trước hãng (ví dụ "STO RASTAR").
  best=best.filter((t,i)=>!(i>0&&/^RT[A-Z]{4,}$/.test(t)));
  if(best.length>1&&best.at(-1)==='RASTAR')best=['RASTAR'];
  return best.length?best.join(' '):null;
}
// Khóa chống trùng mẫu: bỏ ngoặc, mã có chữ số, chữ in hoa (thương hiệu), màu sắc và phần biến thể sau dấu '-'.
const COLORS=new Set('màu vàng đậm nhạt xanh lá dương tím hồng cam trắng đỏ đen xám nâu bạc be năm'.split(' '));
function modelKey(name){
  let t=name.replace(/^Đồ [Cc]hơi\s*/,'').replace(/\([^)]*\)/g,' ');
  const dash=t.split(/\s*[-–]\s*/);if(dash.length>1&&dash[0].trim().split(/\s+/).length>=3)t=dash[0];
  t=t.split(/\s+/).filter(w=>w&&!/\d/.test(w)&&!(/^[\p{Lu}\/&.'-]{2,}$/u.test(w))).join(' ');
  return t.toLowerCase().split(/\s+/).filter(w=>w&&!COLORS.has(w)).join(' ');
}
function describe(group,name,body,brand,age){
  const themes=THEMES.filter(([re])=>re.test(name)).map(([,s])=>s).slice(0,2);
  const facts=[];
  if(brand)facts.push(`Thương hiệu: ${brand}.`);
  const pieces=name.match(/\((\d[\d.]*)\s*chi tiết\)/i);if(pieces)facts.push(`Bộ gồm ${pieces[1]} chi tiết.`);
  const scale=name.match(/\b1:(\d{1,3})\b/);if(scale)facts.push(`Tỉ lệ mô hình 1:${scale[1]}.`);
  if(age!==null)facts.push(age===0?'Phù hợp với bé từ vài tháng tuổi.':`Phù hợp từ ${age} tuổi.`);
  if(/pin|sạc|usb/i.test(body)&&group.category==='Xe & mô hình')facts.push('Dùng pin hoặc sạc.');
  return [name+'.',...themes,group.description,...facts,'Giá, tồn kho và độ tuổi trên Toyjoy là dữ liệu minh họa; đối chiếu thông tin nhà sản xuất tại trang nguồn.'].join(' ');
}

const selected=new Set();
async function getProducts(group,cachedRows){
 const host=group.host||'https://www.mykingdom.com.vn';
 const r=await fetch(`${host}/collections/${group.handle}/products.json?limit=250`,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'Toyjoy student project (CT221H)'}});
 if(!r.ok)throw new Error(`Nguồn ${group.handle}: HTTP ${r.status}`);
 const feed=(await r.json()).products||[];
 const byId=new Map(feed.map(p=>[String(p.id),p]));
 const modelKeys=new Set(),rows=[],perBrand=new Map();
 const cap=group.maxPerBrand||Infinity;
 const countBrand=b=>perBrand.set(b,(perBrand.get(b)||0)+1);
 // 1) Giữ sản phẩm đã có (SKU, ảnh, giá, tồn kho), chỉ làm mới mô tả, thương hiệu, độ tuổi nếu nguồn còn sản phẩm.
 for(const old of cachedRows.filter(x=>x.category===group.category)){
  const id=old.sku.split('-')[1];const p=byId.get(id);
  selected.add(host+':'+id);modelKeys.add(modelKey(old.name));
  if(p){const body=clean(p.body_html);const brand=group.host?(p.vendor||null):brandOf(p.title)||old.brand;const age=group.host?null:ageOf(p.title,body);
   rows.push({...old,brand,min_age:age??group.age,description:describe(group,old.name,body,brand,age)});countBrand(brand);}
  else{rows.push(old);countBrand(old.brand);}
  if(rows.length===group.count)break;
 }
 // 2) Bổ sung sản phẩm mới, ưu tiên hàng còn bán và khớp từ khóa ưu tiên.
 const candidates=feed.filter(p=>p.images?.[0]?.src&&p.variants?.some(v=>Number(v.price)>0)&&!group.exclude?.test(p.title));
 const avail=p=>Number(p.variants.some(v=>v.available));
 candidates.sort((a,b)=>(group.prefer?Number(group.prefer.test(b.title))-Number(group.prefer.test(a.title)):0)||avail(b)-avail(a));
 for(const p of candidates){
  if(rows.length>=group.count)break;
  const key=host+':'+p.id;if(selected.has(key))continue;
  const mk=modelKey((group.category==='Rubik'?'Rubik ':'')+p.title);
  if(!mk||modelKeys.has(mk))continue;
  selected.add(key);modelKeys.add(mk);
  const name=(group.category==='Rubik'?'Rubik '+p.title:p.title.replace(/^Đồ [Cc]hơi\s*/,'')).replace(/\s+/g,' ').trim().slice(0,150);
  const image=new URL(p.images[0].src);image.searchParams.set('width','800');
  const price=group.host?129000+rows.length*70000:Math.max(1000,Math.round(Number(p.variants.find(v=>Number(v.price)>0).price)/1000)*1000);
  if(price>100000000)continue;
  const body=clean(p.body_html),brand=group.host?(p.vendor||null):brandOf(p.title),age=group.host?null:ageOf(p.title,body);
  // Đa dạng: mỗi thương hiệu tối đa `cap` món mới trong một nhóm.
  if((perBrand.get(brand)||0)>=cap){selected.delete(key);modelKeys.delete(mk);continue;}
  countBrand(brand);
  rows.push({sku:(group.host?'SCS-':'MKD-')+p.id,name,description:describe(group,name,body,brand,age),category:group.category,price,original_price:null,
   stock:18+(rows.length*7)%45,min_age:age??group.age,max_age:99,art:group.art,color:'#f7f7f2',badge:null,active:true,image_alt:name,
   source_url:`${host}/products/${p.handle}`,source_name:group.host?'SpeedCubeShop':'MyKingdom',brand,image_source_url:image.href,_new:true});
 }
 if(rows.length!==group.count)throw new Error(`Nhóm ${group.category} chỉ lấy được ${rows.length}/${group.count}`);
 return rows;
}
async function downloadPhoto(row){
 await mkdir('public/products',{recursive:true});
 const key=row.sku.toLowerCase();
 // Ảnh lưu cục bộ để bản demo không phụ thuộc liên kết ngoài.
 const r=await fetch(row.image_source_url,{signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw new Error(`${row.sku}: tải ảnh HTTP ${r.status}`);
 const mime=r.headers.get('content-type')||'';
 if(!/^image\/(jpeg|png|webp|avif)/.test(mime))throw new Error(`${row.sku}: nguồn không trả ảnh`);
 const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length<1000||bytes.length>8_000_000)throw new Error(`${row.sku}: dung lượng ảnh không hợp lệ`);
 const ext=mime.includes('png')?'png':mime.includes('webp')?'webp':mime.includes('avif')?'avif':'jpg';
 const target=`public/products/${key}.${ext}`;await writeFile(target,bytes);row.image_url=`/products/${key}.${ext}`;
}
async function writeSources(rows,fetchedAt){
 const esc=s=>String(s).replace(/\|/g,'\\|');
 const lines=[
  '# Nguồn ảnh danh mục Toyjoy','',
  `${rows.length} ảnh sản phẩm thật được lưu trong \`public/products/\` để dùng cho bản demo đồ án. Nguồn và quyền đối với ảnh thuộc các đơn vị tương ứng; việc ghi nguồn không phải tuyên bố ảnh có giấy phép mở. Toyjoy không phải website đại diện cho các cửa hàng nguồn.`,'',
  'Tên thương hiệu và mẫu sản phẩm lấy từ danh mục công khai; mô tả cho bản demo được viết lại. Giá, tuổi lọc và tồn kho là dữ liệu minh họa.','',
  '## Ảnh banner trang chủ','',
  '`public/banner-toys.jpg`: ảnh “wooden train set” của Jerry Wang (@jerry_318) trên Unsplash, https://unsplash.com/photos/wooden-train-set-qBrF1yu5Wys, dùng theo Unsplash License; tác giả ghi chú không dùng cho mục đích thương mại, Toyjoy chỉ dùng trong đồ án học tập. Ảnh đã được cắt ngang tỉ lệ 3:1.','',
  `Ngày lấy dữ liệu sản phẩm: ${fetchedAt.slice(0,10)}`,'',
  '| Sản phẩm | Nhóm | Nguồn | Ảnh cục bộ |','| --- | --- | --- | --- |',
  ...rows.map(r=>`| ${esc(r.name)} | ${esc(r.category)} | [${r.source_name}](${r.source_url}) | ${r.image_url} |`)
 ];
 await writeFile('docs/IMAGE_SOURCES.md',lines.join('\n')+'\n');
}

try{
 let rows;
 if(process.argv.includes('--from-cache'))rows=JSON.parse(await readFile('data/photo-catalog.json','utf8')).products;
 else{
  let cached=[];try{cached=JSON.parse(await readFile('data/photo-catalog.json','utf8')).products;}catch{/* lần đầu chưa có cache */}
  console.log(`Đang lấy sản phẩm từ các danh mục công khai (giữ ${cached.length} sản phẩm đã có)...`);
  const collections=[];for(const group of groups){collections.push(await getProducts(group,cached));console.log(group.category,collections.at(-1).length,'(mới:',collections.at(-1).filter(r=>r._new).length+')');}
  // Xếp xen kẽ các nhóm để trang danh mục mặc định đa dạng.
  rows=[];const most=Math.max(...groups.map(g=>g.count));
  for(let i=0;i<most;i++)for(const list of collections)if(list[i])rows.push({...list[i],sort_order:rows.length});
  const fresh=rows.filter(r=>r._new||!r.image_url);let cursor=0,completed=0;
  await Promise.all(Array.from({length:4},async()=>{while(cursor<fresh.length){const row=fresh[cursor++];await downloadPhoto(row);completed++;if(completed%10===0)console.log(`Đã tải ${completed}/${fresh.length} ảnh mới`);}}));
  rows=rows.map(({_new,...r})=>r);
  const fetchedAt=new Date().toISOString();
  await mkdir('data',{recursive:true});await writeFile('data/photo-catalog.json',JSON.stringify({fetched_at:fetchedAt,purpose:'Dữ liệu và ảnh tham khảo cho đồ án; không đại diện giá bán hoặc tồn kho của nhà cung cấp.',products:rows},null,2)+'\n');
  await writeSources(rows,fetchedAt);
 }
 if(rows.length!==TOTAL)throw new Error(`Danh mục phải có đúng ${TOTAL} sản phẩm (hiện có ${rows.length}).`);
 for(const row of rows){if(!/^\/products\/[a-z0-9-]+\.(jpg|png|webp|avif)$/.test(row.image_url))throw new Error('Đường dẫn ảnh không hợp lệ');await stat('public'+row.image_url);}
 if(process.argv.includes('--fetch-only')){console.log(JSON.stringify({cached:rows.length,categories:groups.map(g=>({name:g.category,count:g.count}))}));}
 else{
  await transaction('import: ảnh đồ chơi thật',async c=>{
   // Giữ ID, đơn hàng và lịch sử tồn kho cũ; chỉ ẩn danh mục SVG minh họa ban đầu.
   await c.query("UPDATE products SET active=false WHERE sku ~ '^TJ-[0-9]{3}$' AND active");
   for(const row of rows){const keys=Object.keys(row);const updates=keys.filter(k=>!['sku','stock'].includes(k));await c.query(`INSERT INTO products(${keys.join(',')}) VALUES(${keys.map((_,i)=>'$'+(i+1)).join(',')}) ON CONFLICT(sku) DO UPDATE SET ${updates.map(k=>k+'=EXCLUDED.'+k).join(',')}`,Object.values(row));}
  });
  console.log(JSON.stringify({imported:rows.length,categories:groups.map(g=>({name:g.category,count:g.count})),localPhotos:rows.length,oldOrdersPreserved:true}));
 }
}finally{await pool.end();}
