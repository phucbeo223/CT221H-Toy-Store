'use client';
// Các thành phần giao diện cửa hàng Toyjoy theo thiết kế mới (B1 trang chủ, B2 tìm kiếm, B4 giỏ hàng & thanh toán).
// Chỉ hiển thị; dữ liệu và thao tác được truyền vào từ components/shop.tsx.
import {useState,type ReactNode,type FormEvent} from 'react';
import {PawPrint,Baby,Blocks,Grid3x3,Dices,Car,Palette,GraduationCap,Gift,ShieldCheck,Truck,Sparkles,Heart,Search,X,ShoppingBag,Bell,UserRound,ArrowRight,ArrowLeft,Check,CircleX,Info,Minus,Plus,Trash2,LoaderCircle,MapPin,Wallet,Banknote,Copy,TriangleAlert,type LucideIcon} from 'lucide-react';
import ProductImage from './product-image';
import {money,type Product,type User} from '@/lib/toyjoy';

// ------------------------------------------------------------------ dữ liệu dùng chung
export type CartItem={product:Product;quantity:number};
export type FilterState={categories:string[];age:string;minPrice:string;maxPrice:string;inStock:boolean};
export const EMPTY_FILTERS:FilterState={categories:[],age:'',minPrice:'',maxPrice:'',inStock:false};
export const AGE_RANGES:{key:string;label:string;min:number;max:number}[]=[
  {key:'0-2',label:'0–2',min:0,max:2},{key:'3-5',label:'3–5',min:3,max:5},{key:'6-8',label:'6–8',min:6,max:8},
  {key:'9-12',label:'9–12',min:9,max:12},{key:'12+',label:'12+',min:12,max:99}
];
const TONES=['#f7e2d6','#e9e2f3','#dcebb4'];
const SOFT=['#f7ece4','#efeaf6','#eef3df'];
export const CATEGORY_META:Record<string,{icon:LucideIcon;tone:number}>={
  'Thú bông':{icon:PawPrint,tone:0},'Búp bê':{icon:Baby,tone:1},'LEGO':{icon:Blocks,tone:2},'Rubik':{icon:Grid3x3,tone:0},
  'Cờ & board game':{icon:Dices,tone:1},'Xe & mô hình':{icon:Car,tone:2},'Sáng tạo':{icon:Palette,tone:0},'Giáo dục':{icon:GraduationCap,tone:1}
};
export const softBg=(category:string)=>SOFT[CATEGORY_META[category]?.tone??2];
export const ageLabel=(p:Product)=>p.max_age>=99?`${p.min_age}+ tuổi`:`${p.min_age}–${p.max_age} tuổi`;
export function matchesFilters(p:Product,f:FilterState){
  if(f.categories.length&&!f.categories.includes(p.category))return false;
  const range=AGE_RANGES.find(r=>r.key===f.age);
  if(range&&!(p.min_age<=range.max&&p.max_age>=range.min))return false;
  if(f.minPrice&&Number(p.price)<Number(f.minPrice))return false;
  if(f.maxPrice&&Number(p.price)>Number(f.maxPrice))return false;
  if(f.inStock&&!p.stock)return false;
  return true;
}
type Badge={label:string;kind:'sale'|'low'|'out'|'hot'};
export function badgeOf(p:Product,bestSellers:Set<number>):Badge|null{
  if(!p.stock)return {label:'Tạm hết hàng',kind:'out'};
  if(p.stock<=5)return {label:'Sắp hết',kind:'low'};
  if(p.original_price&&Number(p.original_price)>Number(p.price))return {label:`Giảm ${Math.round((1-Number(p.price)/Number(p.original_price))*100)}%`,kind:'sale'};
  if(bestSellers.has(p.id))return {label:'Bán chạy',kind:'hot'};
  return null;
}

// ------------------------------------------------------------------ header & chân trang
export function Logo({size='md'}:{size?:'md'|'sm'}){
  return <span className={'sf-logo '+size}>toyjoy<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/></svg></span>;
}
export function Header(props:{user:User|null;count:number;unread:number;favoriteOnly:boolean;inAdmin:boolean;
  onHome:()=>void;onExplore:()=>void;onLearn:()=>void;onStory:()=>void;onSearch:()=>void;onFavorites:()=>void;onNotifications:()=>void;onAccount:()=>void;onCart:()=>void}){
  const {user,count,unread}=props;
  return <>
    <div className="sf-announce"><Gift size={16} aria-hidden="true"/><span>Gói quà miễn phí cho mọi đơn hàng</span></div>
    <header className="sf-header">
      <div className="sf-header-in">
        <button className="sf-home" aria-label="Toyjoy – về trang chủ" onClick={props.onHome}><Logo/></button>
        <nav className="sf-nav" aria-label="Điều hướng chính">
          <button className={!props.inAdmin?'on':''} onClick={props.onExplore}>Khám phá đồ chơi</button>
          <button onClick={props.onLearn}>Chơi &amp; học</button>
          <button onClick={props.onStory}>Câu chuyện Toyjoy</button>
        </nav>
        <div className="sf-actions">
          <button className="sf-icon" aria-label="Tìm kiếm" onClick={props.onSearch}><Search size={20}/></button>
          <button className={'sf-icon'+(props.favoriteOnly?' on':'')} aria-label="Sản phẩm yêu thích" aria-pressed={props.favoriteOnly} onClick={props.onFavorites}><Heart size={20} fill={props.favoriteOnly?'currentColor':'none'}/></button>
          <button className="sf-icon" aria-label={unread?`Thông báo, ${unread} chưa đọc`:'Thông báo'} onClick={props.onNotifications}><Bell size={20}/>{unread>0&&<span className="sf-dot">{unread>9?'9+':unread}</span>}</button>
          <button className="sf-account" aria-label="Tài khoản" onClick={props.onAccount}><UserRound size={20}/><span>{user?user.name.split(' ').at(-1):'Đăng nhập'}</span></button>
          <button className="sf-cart" aria-label={`Giỏ hàng, ${count} món`} onClick={props.onCart}><ShoppingBag size={18}/><span>Giỏ hàng</span><b>{count}</b></button>
        </div>
      </div>
    </header>
  </>;
}
export function Footer({onAbout,onPolicy,onAccount,onOrders}:{onAbout:()=>void;onPolicy:()=>void;onAccount:()=>void;onOrders:()=>void}){
  return <footer className="sf-footer">
    <div className="sf-footer-in">
      <div className="sf-footer-brand"><Logo size="sm"/><span>Đồ chơi an toàn, sáng tạo cho bé mỗi ngày.</span></div>
      <nav aria-label="Về Toyjoy"><b>Một chút về Toyjoy</b><button onClick={onAbout}>Câu chuyện của chúng mình</button><button onClick={onPolicy}>Giao hàng &amp; đổi trả</button></nav>
      <nav aria-label="Hỗ trợ"><b>Ở đây để giúp bạn</b><button onClick={onAccount}>Tài khoản của bạn</button><button onClick={onOrders}>Đơn hàng của bạn</button></nav>
      <nav aria-label="Đồ án"><b>Đồ án CT221H</b><span>Hệ quản trị cơ sở dữ liệu</span><span>PostgreSQL 18 · Gemini AI</span></nav>
    </div>
    <div className="sf-footer-bottom"><span>© 2026 Toyjoy. Website đồ án – sản phẩm, đơn hàng lịch sử và ví là dữ liệu minh họa.</span></div>
  </footer>;
}

// ------------------------------------------------------------------ trang chủ
export function CategoryTiles({counts,total,onPick}:{counts:Record<string,number>;total:number;onPick:(c:string|null)=>void}){
  const cats=Object.keys(CATEGORY_META).filter(c=>counts[c]);
  return <section className="sf-section" aria-labelledby="dm">
    <div className="sf-section-head"><h2 id="dm">Khám phá theo danh mục</h2><button className="sf-link accent" onClick={()=>onPick(null)}>Xem tất cả {total} món</button></div>
    <div className="sf-cats">{cats.map(c=>{const M=CATEGORY_META[c];const Icon=M.icon;return <button key={c} className="sf-cat" onClick={()=>onPick(c)}>
      <span className="sf-cat-icon" style={{background:TONES[M.tone]}}><Icon size={22} aria-hidden="true"/></span>
      <span><b>{c}</b><small>{counts[c]} món</small></span>
    </button>;})}</div>
  </section>;
}
export function Benefits(){
  const items:[LucideIcon,string,string,string][]=[[ShieldCheck,'An toàn cho bé','Chất liệu thân thiện',TONES[2]],[Gift,'Gói quà xinh miễn phí','Cho mọi đơn hàng',TONES[0]],[Truck,'Giao tận nhà','Phí 0 ₫ trong bản demo',TONES[1]],[Sparkles,'Nuôi sáng tạo','Mỗi lần chơi, một khám phá',TONES[2]]];
  return <section className="sf-section tight" aria-label="Cam kết của Toyjoy"><div className="sf-benefits">{items.map(([Icon,t,s,bg])=><div key={t}><span style={{background:bg}}><Icon size={22} aria-hidden="true"/></span><span><b>{t}</b><small>{s}</small></span></div>)}</div></section>;
}
export function AiPromo({onAsk,aiReady}:{onAsk:(q:string)=>void;aiReady:boolean}){
  const [q,setQ]=useState('');
  const go=(text:string)=>{if(text.trim())onAsk(text.trim());};
  return <section className="sf-section" aria-labelledby="ai-h"><div className="sf-ai">
    <div className="sf-ai-copy">
      <p className="sf-eyebrow purple"><Sparkles size={16} aria-hidden="true"/> TƯ VẤN BẰNG AI</p>
      <h2 id="ai-h">Món quà vừa ý bé.</h2>
      <p>Kể cho Toyjoy về bé: tuổi, sở thích, ngân sách. Trợ lý tìm theo ý nghĩa, bạn không cần gõ đúng tên món đồ chơi.</p>
      {!aiReady&&<p className="sf-note"><Info size={16} aria-hidden="true"/> Tìm kiếm AI đang chờ cấu hình khóa Gemini. Bạn vẫn có thể tìm theo từ khóa.</p>}
    </div>
    <form className="sf-ai-form" onSubmit={e=>{e.preventDefault();go(q);}}>
      <label htmlFor="ai-q">Bạn đang tìm quà cho bé thế nào?</label>
      <div className="sf-ai-input"><Search size={20} aria-hidden="true"/><input id="ai-q" value={q} onChange={e=>setQ(e.target.value)} placeholder="Quà sáng tạo cho bé 6 tuổi, dưới 300 nghìn"/><button className="sf-btn dark">Khám phá ngay</button></div>
      <div className="sf-chips">{['Bé 3 tuổi thích âm nhạc','Quà sinh nhật dưới 500 nghìn','Giúp bé tập trung'].map(t=><button type="button" key={t} onClick={()=>{setQ(t);go(t);}}>{t}</button>)}</div>
    </form>
  </div></section>;
}
export function Story({onLearn}:{onLearn:()=>void}){
  return <section className="sf-section" aria-labelledby="story-h"><div className="sf-story">
    <div className="sf-story-art" aria-hidden="true"><i className="a"/><i className="b"/><i className="c"/><i className="d"/><i className="e"/></div>
    <div>
      <p className="sf-eyebrow">CÂU CHUYỆN TOYJOY</p>
      <h2 id="story-h">Tuổi thơ không cần quá nhiều. Chỉ cần đủ niềm vui.</h2>
      <p>Toyjoy chọn từng món đồ chơi như chọn quà cho chính con mình: an toàn, bền, và đủ thú vị để bé muốn quay lại chơi mỗi ngày.</p>
      <button className="sf-link" onClick={onLearn}>Đọc câu chuyện của chúng tôi <ArrowRight size={18}/></button>
    </div>
  </div></section>;
}

// ------------------------------------------------------------------ tìm kiếm & bộ lọc (B2)
export function SearchPanel({semantic,setSemantic,aiReady,query,setQuery,onSubmit,onClear}:{semantic:boolean;setSemantic:(b:boolean)=>void;aiReady:boolean;query:string;setQuery:(s:string)=>void;onSubmit:()=>void;onClear:()=>void}){
  return <section className="sf-search" aria-label="Tìm kiếm">
    <div className="sf-seg" role="group" aria-label="Chế độ tìm kiếm">
      <button aria-pressed={!semantic} className={!semantic?'on':''} onClick={()=>setSemantic(false)}><Search size={16} aria-hidden="true"/>Từ khóa</button>
      <button aria-pressed={semantic} className={semantic?'on':''} disabled={!aiReady} onClick={()=>setSemantic(true)}><Sparkles size={16} aria-hidden="true"/>Tìm bằng AI{!aiReady&&<span className="sf-tag">Chờ cấu hình</span>}</button>
    </div>
    <form className="sf-search-form" onSubmit={(e:FormEvent)=>{e.preventDefault();onSubmit();}}>
      <label htmlFor="q">{semantic?'Mô tả điều bạn cần':'Tên đồ chơi'}</label>
      <div className="sf-search-box">
        <Search size={20} aria-hidden="true"/>
        <input id="q" value={query} onChange={e=>setQuery(e.target.value)} placeholder={semantic?'Ví dụ: quà giúp bé 5 tuổi tập trung, dưới 300 nghìn':'Tên đồ chơi, ví dụ: gấu bông'}/>
        {query&&<button type="button" className="sf-icon" aria-label="Xóa nội dung" onClick={onClear}><X size={18}/></button>}
        <button className="sf-btn dark">Tìm</button>
      </div>
    </form>
    {semantic?<p className="sf-hint"><Sparkles size={15} aria-hidden="true"/> Tìm theo ý nghĩa bằng Gemini, không cần gõ đúng tên.</p>
      :!aiReady?<p className="sf-hint info"><Info size={15} aria-hidden="true"/> Tìm kiếm AI đang chờ cấu hình. Bạn vẫn có thể tìm theo từ khóa.</p>:null}
  </section>;
}
export function FilterPanel({filters,setFilters,counts,onClear}:{filters:FilterState;setFilters:(f:FilterState)=>void;counts:Record<string,number>;onClear:()=>void}){
  const cats=Object.keys(CATEGORY_META).filter(c=>counts[c]);
  const toggleCat=(c:string)=>setFilters({...filters,categories:filters.categories.includes(c)?filters.categories.filter(x=>x!==c):[...filters.categories,c]});
  return <div className="sf-filters">
    <fieldset><legend>Danh mục</legend>{cats.map(c=><label key={c} className="sf-check"><input type="checkbox" checked={filters.categories.includes(c)} onChange={()=>toggleCat(c)}/><span>{c}</span><small>{counts[c]}</small></label>)}</fieldset>
    <fieldset><legend>Độ tuổi của bé</legend><div className="sf-pills">{AGE_RANGES.map(r=><button type="button" key={r.key} aria-pressed={filters.age===r.key} className={filters.age===r.key?'on':''} onClick={()=>setFilters({...filters,age:filters.age===r.key?'':r.key})}>{filters.age===r.key&&<Check size={14}/>}{r.label}</button>)}</div></fieldset>
    <fieldset><legend>Khoảng giá (đồng)</legend><div className="sf-price">
      <label>Từ<input inputMode="numeric" placeholder="0" value={filters.minPrice} onChange={e=>setFilters({...filters,minPrice:e.target.value.replace(/\D/g,'')})}/></label>
      <label>Đến<input inputMode="numeric" placeholder="Tối đa" value={filters.maxPrice} onChange={e=>setFilters({...filters,maxPrice:e.target.value.replace(/\D/g,'')})}/></label>
    </div><div className="sf-pills small">{[['','300000','Dưới 300 nghìn'],['300000','1000000','300 nghìn – 1 triệu'],['1000000','','Trên 1 triệu']].map(([a,b,l])=><button type="button" key={l} className={filters.minPrice===a&&filters.maxPrice===b?'on':''} onClick={()=>setFilters({...filters,minPrice:a,maxPrice:b})}>{l}</button>)}</div></fieldset>
    <label className="sf-switch"><span>Chỉ hiện món còn hàng</span><input type="checkbox" role="switch" checked={filters.inStock} onChange={e=>setFilters({...filters,inStock:e.target.checked})}/></label>
    <button className="sf-btn outline full" onClick={onClear}>Xóa bộ lọc</button>
  </div>;
}
export function activeChips(f:FilterState,setFilters:(f:FilterState)=>void){
  const chips:{label:string;clear:()=>void}[]=[];
  f.categories.forEach(c=>chips.push({label:c,clear:()=>setFilters({...f,categories:f.categories.filter(x=>x!==c)})}));
  const range=AGE_RANGES.find(r=>r.key===f.age);if(range)chips.push({label:`${range.label} tuổi`,clear:()=>setFilters({...f,age:''})});
  if(f.minPrice||f.maxPrice)chips.push({label:f.minPrice&&f.maxPrice?`${money(f.minPrice)} – ${money(f.maxPrice)}`:f.maxPrice?`Dưới ${money(f.maxPrice)}`:`Từ ${money(f.minPrice)}`,clear:()=>setFilters({...f,minPrice:'',maxPrice:''})});
  if(f.inStock)chips.push({label:'Còn hàng',clear:()=>setFilters({...f,inStock:false})});
  return chips;
}
export function ProductCard({p,badge,favorite,showMatch,onFavorite,onOpen,onAdd}:{p:Product;badge:Badge|null;favorite:boolean;showMatch:boolean;onFavorite:()=>void;onOpen:()=>void;onAdd:()=>void}){
  const match=typeof p.similarity==='number'?Math.max(0,Math.round(Number(p.similarity)*100)):null;
  return <article className={'sf-card'+(!p.stock?' out':'')}>
    <div className="sf-card-img" style={{background:softBg(p.category)}}>
      <button className="sf-card-open" onClick={onOpen} aria-label={'Xem '+p.name}><ProductImage product={p}/></button>
      {badge&&<span className={'sf-badge '+badge.kind}>{badge.kind==='low'&&<TriangleAlert size={12} aria-hidden="true"/>}{badge.label}</span>}
      <button className={'sf-fav'+(favorite?' on':'')} aria-label={(favorite?'Bỏ yêu thích ':'Thêm vào yêu thích ')+p.name} aria-pressed={favorite} onClick={onFavorite}><Heart size={18} fill={favorite?'currentColor':'none'}/></button>
    </div>
    {showMatch&&match!==null&&<div className="sf-match"><span>Độ phù hợp</span><div role="meter" aria-label="Độ phù hợp" aria-valuemin={0} aria-valuemax={100} aria-valuenow={match}><i style={{width:match+'%'}}/></div><b>{match}%</b></div>}
    <div className="sf-card-body">
      <span className="sf-meta">{p.category} · {ageLabel(p)}</span>
      <button className="sf-card-name" onClick={onOpen} title={p.name}>{p.name}</button>
      <div className="sf-price-row"><b>{money(p.price)}</b>{p.original_price&&Number(p.original_price)>Number(p.price)&&<del>{money(p.original_price)}</del>}</div>
    </div>
    {p.stock?<button className="sf-btn outline full" onClick={onAdd}><ShoppingBag size={17} aria-hidden="true"/>Thêm vào giỏ</button>
      :<button className="sf-btn ghost full" disabled>Tạm hết hàng</button>}
  </article>;
}
export function GridSkeleton(){
  return <div className="sf-grid">{Array.from({length:8},(_,i)=><div className="sf-skel" key={i}><i/><span/><span/><span/></div>)}</div>;
}
export function EmptyState({icon,title,text,children,tone}:{icon:ReactNode;title:string;text:string;children?:ReactNode;tone?:'error'}){
  return <div className={'sf-empty'+(tone?' '+tone:'')} role={tone==='error'?'alert':undefined}><span className="sf-empty-icon">{icon}</span><h3>{title}</h3><p>{text}</p>{children}</div>;
}

// ------------------------------------------------------------------ giỏ hàng (drawer)
export function CartContent({cart,total,count,onQty,onRemove,onCheckout,onContinue}:{cart:CartItem[];total:number;count:number;onQty:(id:number,d:number)=>void;onRemove:(id:number)=>void;onCheckout:()=>void;onContinue:()=>void}){
  if(!cart.length)return <EmptyState icon={<ShoppingBag size={34}/>} title="Giỏ hàng đang chờ niềm vui." text="Chọn một món đồ chơi cho bé nhé."><button className="sf-btn dark" onClick={onContinue}>Khám phá đồ chơi <ArrowRight size={18}/></button></EmptyState>;
  return <div className="sf-cart-body">
    <ul className="sf-cart-list">{cart.map(i=><li key={i.product.id}>
      <div className="sf-thumb" style={{background:softBg(i.product.category)}}><ProductImage product={i.product}/></div>
      <div className="sf-cart-info">
        <div className="sf-cart-top"><b>{i.product.name}</b><button className="sf-icon small" aria-label={'Xóa '+i.product.name+' khỏi giỏ'} onClick={()=>onRemove(i.product.id)}><Trash2 size={17}/></button></div>
        <span className="sf-meta">{i.product.category} · {ageLabel(i.product)}</span>
        {i.product.stock<=5&&<span className="sf-warn"><TriangleAlert size={14} aria-hidden="true"/>Chỉ còn {i.product.stock} sản phẩm</span>}
        <div className="sf-cart-bottom">
          <div className="sf-stepper" role="group" aria-label={'Số lượng '+i.product.name}><button aria-label="Giảm số lượng" onClick={()=>onQty(i.product.id,-1)}><Minus size={15}/></button><span aria-live="polite">{i.quantity}</span><button aria-label="Tăng số lượng" onClick={()=>onQty(i.product.id,1)}><Plus size={15}/></button></div>
          <b className="num">{money(Number(i.product.price)*i.quantity)}</b>
        </div>
      </div>
    </li>)}</ul>
    <div className="sf-cart-foot">
      <div className="sf-line"><span>Tạm tính ({count} món)</span><span className="num">{money(total)}</span></div>
      <div className="sf-line"><span><Gift size={16} aria-hidden="true"/> Phí giao hàng: 0 ₫ · Gói quà miễn phí</span></div>
      <div className="sf-line total"><b>Tổng cộng</b><b className="num">{money(total)}</b></div>
      <button className="sf-btn dark full lg" onClick={onCheckout}>Tiến hành đặt hàng <ArrowRight size={19}/></button>
      <button className="sf-link center" onClick={onContinue}>Tiếp tục mua sắm</button>
    </div>
  </div>;
}

// ------------------------------------------------------------------ thanh toán (B4: bước 2, bước 3, kết quả)
export type ShippingInfo={name:string;phone:string;detail:string;note:string;save:boolean};
export type CheckoutState={step:'info'|'payment'|'processing'|'success'|'failure';info:ShippingInfo;method:'cod'|'wallet';error?:string;result?:{number:number|null;total:number;method:'cod'|'wallet';wallet:number}};
const PHONE=/^(\+84|0)[0-9]{9,10}$/;
function Stepper({step}:{step:CheckoutState['step']}){
  const idx=step==='info'?1:2;
  const items=['Giỏ hàng','Thông tin nhận hàng','Thanh toán'];
  return <ol className="sf-steps" aria-label="Các bước đặt hàng">{items.map((label,i)=><li key={label} className={i<idx?'done':i===idx?'current':''} aria-current={i===idx?'step':undefined}><span>{i<idx?<Check size={15}/>:i+1}</span>{label}</li>)}</ol>;
}
function Summary({cart,total,method}:{cart:CartItem[];total:number;method?:'cod'|'wallet'}){
  return <aside className="sf-summary" aria-labelledby="sum-h">
    <h2 id="sum-h">Tóm tắt đơn hàng</h2>
    <ul>{cart.map(i=><li key={i.product.id}><div className="sf-thumb sm" style={{background:softBg(i.product.category)}}><ProductImage product={i.product}/><span>{i.quantity}</span></div><span className="name">{i.product.name}</span><span className="num">{money(Number(i.product.price)*i.quantity)}</span></li>)}</ul>
    <div className="sf-lines">
      <div className="sf-line"><span>Tạm tính</span><span className="num">{money(total)}</span></div>
      <div className="sf-line"><span>Phí giao hàng</span><span>0 ₫</span></div>
      <div className="sf-line"><span>Gói quà</span><span>Miễn phí</span></div>
      {method&&<div className="sf-line"><span>Thanh toán</span><span>{method==='wallet'?'Ví demo':'COD'}</span></div>}
    </div>
    <div className="sf-line total"><b>Tổng cộng</b><b className="num">{money(total)}</b></div>
    <p className="sf-hint"><ShieldCheck size={15} aria-hidden="true"/> Giá và tồn kho được kiểm tra lại trên máy chủ trước khi xác nhận.</p>
  </aside>;
}
export function CheckoutView({state,setState,cart,total,user,onBackToCart,onConfirm,onViewOrders,onContinue}:{state:CheckoutState;setState:(s:CheckoutState)=>void;cart:CartItem[];total:number;user:User;onBackToCart:()=>void;onConfirm:()=>void;onViewOrders:()=>void;onContinue:()=>void}){
  const [touched,setTouched]=useState(false);
  const info=state.info;
  const errors={name:info.name.trim().length<2?'Vui lòng nhập tên người nhận.':'',phone:!PHONE.test(info.phone.replace(/\s/g,''))?'Số điện thoại cần đủ 10 chữ số và bắt đầu bằng 0, ví dụ 0901234567.':'',detail:info.detail.trim().length<8?'Ghi rõ số nhà, tên đường, phường/xã (ít nhất 8 ký tự).':''};
  const setInfo=(k:keyof ShippingInfo,v:string|boolean)=>setState({...state,info:{...info,[k]:v}});
  const wallet=Number(user.wallet_balance),enough=wallet>=total;
  if(state.step==='success'&&state.result){const r=state.result;return <main className="sf-checkout"><section className="sf-result ok" aria-live="polite">
    <div role="status" className="sf-result-head"><span className="sf-result-icon"><Check size={34}/></span><h1>Đã đặt hàng thành công</h1><p>Cảm ơn bạn! Toyjoy đang chuẩn bị gói quà cho bé.</p></div>
    <dl className="sf-dl">
      <div><dt>Mã đơn</dt><dd>{r.number?<>TJ-{String(r.number).padStart(5,'0')}<button className="sf-icon small" aria-label="Sao chép mã đơn" onClick={()=>navigator.clipboard?.writeText('TJ-'+String(r.number).padStart(5,'0')).catch(()=>{})}><Copy size={15}/></button></>:'—'}</dd></div>
      <div><dt>Tổng tiền</dt><dd className="num">{money(r.total)}</dd></div>
      <div><dt>Thanh toán</dt><dd>{r.method==='wallet'?'Ví demo · Đã thanh toán':'Khi nhận hàng (COD)'}</dd></div>
      {r.method==='wallet'&&<div><dt>Số dư ví còn lại</dt><dd className="num">{money(r.wallet)}</dd></div>}
    </dl>
    <div className="sf-row"><button className="sf-btn dark" onClick={onViewOrders}>Xem đơn hàng</button><button className="sf-btn outline" onClick={onContinue}>Tiếp tục mua sắm</button></div>
  </section></main>;}
  if(state.step==='failure')return <main className="sf-checkout"><section className="sf-result fail">
    <div role="alert" className="sf-alert"><CircleX size={22} aria-hidden="true"/><div><b>{state.error||'Không thể đặt hàng lúc này'}</b><span>Đơn chưa được tạo, không có khoản tiền nào bị trừ, giỏ hàng vẫn giữ nguyên.</span></div></div>
    <ul className="sf-checklist"><li><Check size={16}/>Giao dịch đã được hoàn tác (ROLLBACK)</li><li><Check size={16}/>Ví demo vẫn là <b>{money(wallet)}</b></li><li><Check size={16}/>Không có đơn hàng nào được ghi</li></ul>
    <div className="sf-row"><button className="sf-btn dark" onClick={onBackToCart}>Về giỏ hàng để chỉnh sửa</button><button className="sf-btn outline" onClick={()=>setState({...state,step:'payment',error:undefined})}>Thử lại</button></div>
  </section></main>;
  return <main className="sf-checkout">
    <Stepper step={state.step}/>
    <div className="sf-checkout-grid">
      {state.step==='info'?<form className="sf-form" noValidate onSubmit={e=>{e.preventDefault();setTouched(true);if(!errors.name&&!errors.phone&&!errors.detail)setState({...state,step:'payment'});}}>
        <div><h1>Thông tin nhận hàng</h1><p className="sf-sub">Toyjoy sẽ gọi trước khi giao để hẹn giờ phù hợp với bạn.</p></div>
        <div className="sf-field"><label htmlFor="ck-name">Người nhận</label><input id="ck-name" value={info.name} onChange={e=>setInfo('name',e.target.value)} autoComplete="name" aria-invalid={touched&&!!errors.name}/>{touched&&errors.name&&<p className="sf-err"><TriangleAlert size={15}/>{errors.name}</p>}</div>
        <div className="sf-field"><label htmlFor="ck-phone">Số điện thoại</label><input id="ck-phone" type="tel" value={info.phone} onChange={e=>setInfo('phone',e.target.value)} autoComplete="tel" placeholder="0901234567" aria-invalid={touched&&!!errors.phone}/>{touched&&errors.phone&&<p className="sf-err"><TriangleAlert size={15}/>{errors.phone}</p>}</div>
        <div className="sf-field"><label htmlFor="ck-addr">Địa chỉ giao hàng</label><textarea id="ck-addr" rows={3} value={info.detail} onChange={e=>setInfo('detail',e.target.value)} autoComplete="street-address" aria-invalid={touched&&!!errors.detail}/>{touched&&errors.detail?<p className="sf-err"><TriangleAlert size={15}/>{errors.detail}</p>:<span className="sf-help">Ghi rõ số nhà, tên đường, phường/xã.</span>}</div>
        <div className="sf-field"><label htmlFor="ck-note">Lời nhắn cho Toyjoy <span className="sf-help">(không bắt buộc)</span></label><input id="ck-note" value={info.note} maxLength={120} onChange={e=>setInfo('note',e.target.value)} placeholder="Ví dụ: gói quà sinh nhật giúp mình nhé"/></div>
        <label className="sf-check"><input type="checkbox" checked={info.save} onChange={e=>setInfo('save',e.target.checked)}/><span>Lưu thông tin này cho lần mua sau</span></label>
        <div className="sf-row between"><button type="button" className="sf-link" onClick={onBackToCart}><ArrowLeft size={18}/>Quay lại giỏ hàng</button><button className="sf-btn dark lg">Tiếp tục đến thanh toán <ArrowRight size={19}/></button></div>
      </form>:<div className="sf-form">
        <h1>Thanh toán</h1>
        <fieldset className="sf-pay"><legend>Chọn cách thanh toán</legend>
          <label className={state.method==='cod'?'on':''}><input type="radio" name="pay" checked={state.method==='cod'} onChange={()=>setState({...state,method:'cod'})}/><span className="sf-pay-icon"><Banknote size={22}/></span><span><b>Thanh toán khi nhận hàng (COD)</b><small>Trả tiền mặt cho người giao hàng khi nhận đồ chơi.</small></span></label>
          <label className={(state.method==='wallet'?'on':'')+(!enough?' disabled':'')}><input type="radio" name="pay" disabled={!enough} checked={state.method==='wallet'} onChange={()=>setState({...state,method:'wallet'})}/><span className="sf-pay-icon"><Wallet size={22}/></span><span>
            <b>Ví demo {enough?<span className="sf-chip ok"><Check size={13}/>Đủ số dư</span>:<span className="sf-chip bad"><TriangleAlert size={13}/>Số dư ví demo không đủ</span>}</b>
            <span className="sf-wallet"><span><small>Số dư hiện tại</small><b className="num">{money(wallet)}</b></span><span><small>Sẽ trừ</small><b className="num">− {money(total)}</b></span><span><small>Còn lại</small><b className="num">{enough?money(wallet-total):'—'}</b></span></span>
            <small>Ví nội bộ để minh họa giao dịch, không phải tiền thật.</small>
          </span></label>
        </fieldset>
        <div className="sf-ship"><MapPin size={20} aria-hidden="true"/><div><b>Giao đến {info.name} · {info.phone}</b><span>{info.detail}</span>{info.note&&<span>Lời nhắn: {info.note}</span>}</div><button className="sf-link" onClick={()=>setState({...state,step:'info'})}>Sửa</button></div>
        <div className="sf-row between"><button className="sf-link" onClick={()=>setState({...state,step:'info'})}><ArrowLeft size={18}/>Quay lại</button>
          <button className="sf-btn dark lg" disabled={state.step==='processing'||!cart.length} aria-busy={state.step==='processing'} onClick={onConfirm}>{state.step==='processing'?<><LoaderCircle size={19} className="spin"/>Đang xác nhận đơn…</>:<>Xác nhận đặt hàng · <span className="num">{money(total)}</span></>}</button></div>
        {state.step==='processing'&&<p className="sf-hint" role="status">Vui lòng không đóng trang. Nút được khóa để tránh gửi đơn hai lần.</p>}
      </div>}
      <Summary cart={cart} total={total} method={state.step==='info'?undefined:state.method}/>
    </div>
  </main>;
}
