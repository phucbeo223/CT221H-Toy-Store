'use client';
// Trang cửa hàng Toyjoy: giữ dữ liệu, giỏ hàng, phiên đăng nhập và điều phối các màn hình.
// Phần hiển thị nằm ở components/store-ui.tsx (theo thiết kế B1, B2, B4).
import {useState,useEffect,useRef,useCallback,useMemo} from 'react';
import {Search,ShoppingBag,ArrowRight,ArrowUpRight,Heart,ShieldCheck,Plus,Minus,Check,X,SlidersHorizontal,Bell,Package,LayoutDashboard,LoaderCircle,LogOut,Sparkles,RefreshCw,WifiOff} from 'lucide-react';
import ToyArt from './toy-art';
import ProductImage from './product-image';
import Modal from './modal';
import Admin from './admin';
import ChatWidget from './chat';
import {api,money,date,statusName,type Product,type User,type Order} from '@/lib/toyjoy';
import {Header,Footer,CategoryTiles,Benefits,AiPromo,Story,SearchPanel,FilterPanel,ProductCard,GridSkeleton,EmptyState,CartContent,CheckoutView,
  activeChips,matchesFilters,badgeOf,softBg,ageLabel,EMPTY_FILTERS,type CartItem,type FilterState,type CheckoutState} from './store-ui';

const PAGE=24;
type Notification={id:number;title:string;body:string;created_at:string;read:boolean};

export default function Shop(){
  // ---------------------------------------------------------------- dữ liệu sản phẩm
  const [allProducts,setAllProducts]=useState<Product[]>([]);
  const [results,setResults]=useState<Product[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [query,setQuery]=useState(''),[search,setSearch]=useState(''),[semantic,setSemantic]=useState(false),[aiResults,setAiResults]=useState(false);
  const [sort,setSort]=useState('popular'),[filters,setFilters]=useState<FilterState>(EMPTY_FILTERS),[limit,setLimit]=useState(PAGE),[aiReady,setAiReady]=useState(false),[reload,setReload]=useState(0);
  // ---------------------------------------------------------------- người dùng, giỏ hàng, giao diện
  const [user,setUser]=useState<User|null>(null),[cart,setCart]=useState<CartItem[]>([]),[favorites,setFavorites]=useState<number[]>([]),[favoriteOnly,setFavoriteOnly]=useState(false),[ready,setReady]=useState(false);
  const [panel,setPanel]=useState<string|null>(null),[detail,setDetail]=useState<Product|null>(null),[quantity,setQuantity]=useState(1),[toast,setToast]=useState(''),[busy,setBusy]=useState(false),[admin,setAdmin]=useState(false);
  const [orders,setOrders]=useState<Order[]>([]),[notifications,setNotifications]=useState<Notification[]>([]),[authMode,setAuthMode]=useState('login'),[formError,setFormError]=useState('');
  const [checkout,setCheckout]=useState<CheckoutState|null>(null);
  const requestKey=useRef(''),catalogRef=useRef<HTMLElement>(null),fetchId=useRef(0);
  const notify=(s:string)=>setToast(s);

  const refreshUser=useCallback(async()=>{try{const r=await api('/auth/me');setUser(r.user);return r.user as User|null;}catch{return null;}},[]);
  useEffect(()=>{
    try{
      const c=JSON.parse(localStorage.getItem('toyjoy-cart')||'[]'),f=JSON.parse(localStorage.getItem('toyjoy-favorites')||'[]');
      if(Array.isArray(c))setCart(c.filter(i=>i?.product?.id&&Number.isInteger(i.quantity)&&i.quantity>0).slice(0,50));
      if(Array.isArray(f))setFavorites(f.filter(Number.isInteger));
    }catch{/* bộ nhớ trình duyệt bị chặn */}
    setReady(true);refreshUser();
    api('/health').then(h=>setAiReady(!!h.gemini)).catch(()=>{});
    api('/products?sort=popular').then(r=>setAllProducts(r.products)).catch(()=>{});
  },[refreshUser]);
  useEffect(()=>{if(ready){try{localStorage.setItem('toyjoy-cart',JSON.stringify(cart));}catch{/* bỏ qua */}requestKey.current=crypto.randomUUID();}},[cart,ready]);
  useEffect(()=>{if(ready){try{localStorage.setItem('toyjoy-favorites',JSON.stringify(favorites));}catch{/* bỏ qua */}}},[favorites,ready]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),4000);return()=>clearTimeout(t);},[toast]);
  // Danh sách kết quả: tìm theo ngữ nghĩa (Gemini) hoặc theo từ khóa; bộ lọc áp dụng phía trình duyệt.
  useEffect(()=>{
    const id=++fetchId.current;
    const task=semantic&&search?api('/search/semantic',{method:'POST',body:JSON.stringify({query:search})})
      :api('/products?'+new URLSearchParams({sort,...(search?{q:search}:{})}));
    Promise.resolve().then(()=>{if(id===fetchId.current){setLoading(true);setError('');}});
    task.then(r=>{if(id===fetchId.current){setResults(r.products);setAiResults(r.mode==='semantic');setLimit(PAGE);}})
      .catch(e=>{if(id===fetchId.current){setError(e.message);setResults([]);setAiResults(false);}})
      .finally(()=>{if(id===fetchId.current)setLoading(false);});
  },[sort,search,semantic,reload]);
  useEffect(()=>{if(user)api('/notifications').then(r=>setNotifications(r.notifications)).catch(()=>{});else Promise.resolve().then(()=>setNotifications([]));},[user,panel]);

  // ---------------------------------------------------------------- số liệu suy ra
  const counts=useMemo(()=>allProducts.reduce<Record<string,number>>((m,p)=>{m[p.category]=(m[p.category]||0)+1;return m;},{}),[allProducts]);
  const bestSellers=useMemo(()=>new Set([...allProducts].sort((a,b)=>Number(b.sold_count||0)-Number(a.sold_count||0)).slice(0,12).map(p=>p.id)),[allProducts]);
  const visible=results.filter(p=>matchesFilters(p,filters)&&(!favoriteOnly||favorites.includes(p.id)));
  const chips=activeChips(filters,setFilters);
  const total=cart.reduce((s,i)=>s+Number(i.product.price)*i.quantity,0),count=cart.reduce((s,i)=>s+i.quantity,0),unread=notifications.filter(n=>!n.read).length;

  // ---------------------------------------------------------------- thao tác
  const close=useCallback(()=>{setPanel(null);setDetail(null);setFormError('');},[]);
  const open=(p:string)=>{setFormError('');setPanel(p);};
  const scrollCatalog=(focus=false)=>{setAdmin(false);setCheckout(null);setTimeout(()=>{catalogRef.current?.scrollIntoView({behavior:'smooth',block:'start'});if(focus)document.getElementById('q')?.focus({preventScroll:true});},30);};
  const addCart=(p:Product,q=1)=>{
    if(!p.stock){notify('Sản phẩm hiện đã hết hàng.');return;}
    const existing=cart.find(i=>i.product.id===p.id);
    if((existing?.quantity||0)+q>Math.min(20,p.stock)){notify('Số lượng vượt quá tồn kho hoặc giới hạn 20 sản phẩm.');return;}
    setCart(c=>existing?c.map(i=>i.product.id===p.id?{product:p,quantity:i.quantity+q}:i):[...c,{product:p,quantity:q}]);
    notify('Đã thêm '+p.name+' vào giỏ hàng');
  };
  const changeQuantity=(id:number,delta:number)=>setCart(c=>c.map(i=>i.product.id===id?{...i,quantity:Math.max(1,Math.min(20,i.product.stock,i.quantity+delta))}:i));
  const toggleFavorite=(id:number)=>setFavorites(f=>f.includes(id)?f.filter(x=>x!==id):[...f,id]);
  const runSearch=(text:string,ai:boolean)=>{setSemantic(ai&&aiReady);setQuery(text);setSearch(text.trim());scrollCatalog();};
  const loadOrders=async()=>{open('orders');setBusy(true);try{setOrders((await api('/orders')).orders);}catch(e){setFormError((e as Error).message);}finally{setBusy(false);}};
  const login=async(e:React.FormEvent<HTMLFormElement>)=>{
    e.preventDefault();setBusy(true);setFormError('');const data=Object.fromEntries(new FormData(e.currentTarget));
    try{await api('/auth/'+(authMode==='login'?'login':'register'),{method:'POST',body:JSON.stringify(data)});await refreshUser();close();notify(authMode==='login'?'Chào mừng bạn trở lại!':'Tài khoản đã được tạo. Chào mừng bạn!');}
    catch(e){setFormError((e as Error).message);}finally{setBusy(false);}
  };
  const startCheckout=()=>{
    if(!user){open('auth');notify('Đăng nhập trước khi đặt hàng nhé.');return;}
    let saved:{name?:string;phone?:string;detail?:string}|null=null;
    try{saved=JSON.parse(localStorage.getItem('toyjoy-address')||'null');}catch{/* bỏ qua */}
    setCheckout({step:'info',info:{name:saved?.name||user.name,phone:saved?.phone||'',detail:saved?.detail||'',note:'',save:true},method:Number(user.wallet_balance)>=total?'wallet':'cod'});
    close();setAdmin(false);window.scrollTo({top:0});
  };
  // Gọi API đặt hàng → máy chủ chạy CALL place_order(...) trong một giao dịch PostgreSQL.
  const confirmOrder=async()=>{
    if(!checkout||!user)return;
    const st=checkout;setCheckout({...st,step:'processing'});
    const note=st.info.note.trim(),detailText=(st.info.detail.trim()+(note?` · Lời nhắn: ${note}`:'')).slice(0,500);
    if(st.info.save){try{localStorage.setItem('toyjoy-address',JSON.stringify({name:st.info.name,phone:st.info.phone,detail:st.info.detail}));}catch{/* bỏ qua */}}
    try{
      const r=await api('/orders',{method:'POST',body:JSON.stringify({items:cart.map(i=>({product_id:i.product.id,quantity:i.quantity})),method:st.method,
        address:{name:st.info.name.trim(),phone:st.info.phone.replace(/\s/g,''),detail:detailText},request_key:requestKey.current})});
      const me=await refreshUser();let number:number|null=null;
      try{const list=(await api('/orders')).orders as Order[];setOrders(list);number=list.find(o=>o.id===r.p_order_id)?.number??null;}catch{/* vẫn báo thành công */}
      setCart([]);setReload(x=>x+1);api('/products?sort=popular').then(x=>setAllProducts(x.products)).catch(()=>{});
      setCheckout({...st,step:'success',result:{number,total:Number(r.p_total),method:st.method,wallet:Number(me?.wallet_balance??0)}});
    }catch(e){setCheckout({...st,step:'failure',error:(e as Error).message});}
  };
  const cancelOrder=async(o:Order)=>{setBusy(true);try{await api('/orders/'+o.id+'/cancel',{method:'POST'});await refreshUser();setOrders((await api('/orders')).orders);notify('Đã hủy đơn, hoàn tồn kho và số dư ví nếu đã thanh toán.');}catch(e){notify((e as Error).message);}finally{setBusy(false);}};
  const clearAll=()=>{setFilters(EMPTY_FILTERS);setFavoriteOnly(false);setSearch('');setQuery('');};

  const filtersCount=filters.categories.length+(filters.age?1:0)+(filters.minPrice||filters.maxPrice?1:0)+(filters.inStock?1:0);
  const catalog=<section className="sf-section sf-catalog" ref={catalogRef} id="do-choi" aria-labelledby="catalog-h">
    <h2 id="catalog-h" className="sf-h1">{favoriteOnly?'Những món bạn yêu thích':'Khám phá đồ chơi'}</h2>
    <SearchPanel semantic={semantic} setSemantic={setSemantic} aiReady={aiReady} query={query} setQuery={setQuery} onSubmit={()=>setSearch(query.trim())} onClear={()=>{setQuery('');setSearch('');}}/>
    <div className="sf-catalog-grid">
      <aside className="sf-filter-side" aria-labelledby="flt"><h3 id="flt"><SlidersHorizontal size={18} aria-hidden="true"/> Bộ lọc của bạn</h3><FilterPanel filters={filters} setFilters={setFilters} counts={counts} onClear={clearAll}/></aside>
      <div className="sf-results">
        {aiResults&&<div className="sf-ai-banner"><Sparkles size={18} aria-hidden="true"/><span><b>Kết quả theo ngữ nghĩa</b> · Gemini embedding · {results.length} món phù hợp nhất</span></div>}
        <div className="sf-results-head">
          <h3>{loading?'Đang tìm…':`${visible.length} kết quả`}{search&&!loading&&<span className="sf-muted"> cho “{search}”</span>}</h3>
          <button className="sf-btn outline sf-filter-open" onClick={()=>open('filters')}><SlidersHorizontal size={17}/>Bộ lọc{filtersCount>0&&<b className="sf-count">{filtersCount}</b>}</button>
          {chips.map(c=><button key={c.label} className="sf-chip-x" aria-label={'Bỏ lọc '+c.label} onClick={c.clear}>{c.label}<X size={15}/></button>)}
          <label className="sf-sort">Sắp xếp<select value={sort} disabled={aiResults} onChange={e=>setSort(e.target.value)}><option value="popular">Gợi ý cho bé</option><option value="price-asc">Giá thấp đến cao</option><option value="price-desc">Giá cao đến thấp</option><option value="newest">Mới nhất</option></select></label>
        </div>
        {loading?<GridSkeleton/>
          :error?<EmptyState tone="error" icon={<WifiOff size={34}/>} title="Không tải được danh sách đồ chơi" text={error+' Giỏ hàng và dữ liệu của bạn vẫn được giữ nguyên.'}><button className="sf-btn dark" onClick={()=>{setSemantic(false);setReload(x=>x+1);}}><RefreshCw size={18}/>Thử lại</button></EmptyState>
          :!visible.length?<EmptyState icon={<Search size={34}/>} title="Chưa tìm thấy món đồ chơi phù hợp." text="Thử thay đổi từ khóa hoặc bỏ bớt bộ lọc nhé."><div className="sf-row center"><button className="sf-btn dark" onClick={clearAll}>Xem tất cả đồ chơi</button><button className="sf-btn outline" onClick={()=>setFilters(EMPTY_FILTERS)}>Xóa bộ lọc</button></div></EmptyState>
          :<>
            <div className="sf-grid">{visible.slice(0,limit).map(p=><ProductCard key={p.id} p={p} badge={badgeOf(p,bestSellers)} favorite={favorites.includes(p.id)} showMatch={aiResults}
              onFavorite={()=>toggleFavorite(p.id)} onOpen={()=>{setDetail(p);setQuantity(1);}} onAdd={()=>addCart(p)}/>)}</div>
            {visible.length>limit&&<div className="sf-row center"><button className="sf-btn outline" onClick={()=>setLimit(l=>l+PAGE)}>Xem thêm {Math.min(PAGE,visible.length-limit)} món</button></div>}
          </>}
      </div>
    </div>
  </section>;

  return <>
    <Header user={user} count={count} unread={unread} favoriteOnly={favoriteOnly} inAdmin={admin}
      onHome={()=>{setAdmin(false);setCheckout(null);window.scrollTo({top:0,behavior:'smooth'});}}
      onExplore={()=>{setFavoriteOnly(false);scrollCatalog();}}
      onLearn={()=>{setFilters({...EMPTY_FILTERS,categories:['Giáo dục']});setFavoriteOnly(false);scrollCatalog();}}
      onStory={()=>open('about')} onSearch={()=>scrollCatalog(true)}
      onFavorites={()=>{setFavoriteOnly(v=>!v);scrollCatalog();}}
      onNotifications={()=>{if(!user){open('auth');return;}open('notifications');api('/notifications/read',{method:'POST'}).catch(()=>{});}}
      onAccount={()=>open(user?'account':'auth')} onCart={()=>open('cart')}/>
    {admin&&user?.role==='admin'?<Admin user={user} notify={notify} onBack={()=>setAdmin(false)}/>
      :checkout&&user?<CheckoutView state={checkout} setState={setCheckout} cart={cart} total={total} user={user}
        onBackToCart={()=>{setCheckout(null);open('cart');}} onConfirm={confirmOrder} onViewOrders={()=>{setCheckout(null);loadOrders();}} onContinue={()=>{setCheckout(null);window.scrollTo({top:0});}}/>
      :<main className="sf-main">
        <section className="sf-banner" aria-label="Toyjoy – cửa hàng đồ chơi">{/* eslint-disable-line @next/next/no-img-element -- ảnh tĩnh trong public */}<img src="/banner-toys.jpg" alt="Đoàn tàu gỗ, nhà ga và hàng cây đồ chơi trên thảm xanh nhạt" width={2000} height={667} fetchPriority="high"/></section>
        <CategoryTiles counts={counts} total={allProducts.length} onPick={c=>{setFilters(c?{...EMPTY_FILTERS,categories:[c]}:EMPTY_FILTERS);setFavoriteOnly(false);scrollCatalog();}}/>
        <Benefits/>
        <AiPromo aiReady={aiReady} onAsk={q=>runSearch(q,true)}/>
        {catalog}
        <Story onLearn={()=>open('about')}/>
      </main>}
    <Footer onAbout={()=>open('about')} onPolicy={()=>open('policy')} onAccount={()=>open(user?'account':'auth')} onOrders={()=>user?loadOrders():open('auth')}/>

    <ChatWidget key={user?.id||'guest'} user={user} onLogin={()=>open('auth')} onAdd={addCart}/>

    {detail&&<Modal title="Chi tiết sản phẩm" onClose={close} wide><div className="sf-detail">
      <div className="sf-detail-img" style={{background:softBg(detail.category)}}><ProductImage product={detail} eager/></div>
      <div className="sf-detail-info">
        <span className="sf-meta">{detail.category} · {ageLabel(detail)}</span>
        <h2>{detail.name}</h2>
        <div className="sf-price-row big"><b>{money(detail.price)}</b>{detail.original_price&&Number(detail.original_price)>Number(detail.price)&&<><del>{money(detail.original_price)}</del><span className="sf-chip ok">Tiết kiệm {money(Number(detail.original_price)-Number(detail.price))}</span></>}</div>
        <p className={detail.stock<=5?'sf-warn':'sf-muted'}>{detail.stock?(detail.stock<=5?`Chỉ còn ${detail.stock} sản phẩm`:`Còn ${detail.stock} sản phẩm`):'Tạm hết hàng'} · Mã {detail.sku}</p>
        <p className="sf-desc">{detail.description}</p>
        {detail.source_url&&<a className="sf-source" href={detail.source_url} target="_blank" rel="noopener noreferrer">Ảnh &amp; thông tin tham khảo: {detail.source_name} <ArrowUpRight size={14}/></a>}
        <div className="sf-row">
          <div className="sf-stepper" role="group" aria-label="Số lượng"><button aria-label="Giảm số lượng" onClick={()=>setQuantity(q=>Math.max(1,q-1))}><Minus size={16}/></button><span>{quantity}</span><button aria-label="Tăng số lượng" onClick={()=>setQuantity(q=>Math.min(20,detail.stock,q+1))}><Plus size={16}/></button></div>
          <button className="sf-btn dark grow" disabled={!detail.stock} onClick={()=>addCart(detail,quantity)}><ShoppingBag size={18}/> Thêm vào giỏ hàng</button>
          <button className={'sf-icon bordered'+(favorites.includes(detail.id)?' on':'')} aria-label="Yêu thích" aria-pressed={favorites.includes(detail.id)} onClick={()=>toggleFavorite(detail.id)}><Heart size={20} fill={favorites.includes(detail.id)?'currentColor':'none'}/></button>
        </div>
        <p className="sf-hint"><ShieldCheck size={16}/> An toàn cho bé · Gói quà miễn phí</p>
      </div>
    </div></Modal>}
    {panel==='cart'&&<Modal title={`Giỏ hàng của bạn (${count} món)`} onClose={close} variant="drawer"><CartContent cart={cart} total={total} count={count} onQty={changeQuantity} onRemove={id=>setCart(c=>c.filter(x=>x.product.id!==id))} onCheckout={startCheckout} onContinue={()=>{close();scrollCatalog();}}/></Modal>}
    {panel==='filters'&&<Modal title="Bộ lọc của bạn" onClose={close} variant="sheet"><FilterPanel filters={filters} setFilters={setFilters} counts={counts} onClear={clearAll}/><button className="sf-btn dark full lg sf-sheet-cta" onClick={close}>Xem {visible.length} kết quả</button></Modal>}
    {panel==='auth'&&<Modal title={authMode==='login'?'Đăng nhập':'Tạo tài khoản'} onClose={close}><p className="sf-muted">Đăng nhập để lưu đơn hàng và nhận những niềm vui mới.</p><form className="form-stack" onSubmit={login}>{authMode==='register'&&<label>Họ và tên<input name="name" required minLength={2} maxLength={100} autoComplete="name"/></label>}<label>Email<input name="email" type="email" required autoComplete="email" maxLength={200}/></label><label>Mật khẩu<input name="password" type="password" required minLength={authMode==='register'?8:1} maxLength={128} autoComplete={authMode==='login'?'current-password':'new-password'}/></label>{formError&&<p className="form-error" role="alert">{formError}</p>}<button className="sf-btn dark full lg" disabled={busy}>{busy&&<LoaderCircle className="spin" size={18}/>} {authMode==='login'?'Đăng nhập':'Tạo tài khoản'}</button></form><button className="sf-link center" onClick={()=>{setAuthMode(v=>v==='login'?'register':'login');setFormError('');}}>{authMode==='login'?'Chưa có tài khoản? Đăng ký':'Đã có tài khoản? Đăng nhập'} <ArrowRight size={16}/></button></Modal>}
    {panel==='account'&&user&&<Modal title={'Xin chào, '+user.name} onClose={close}><div className="sf-wallet-card"><span>Số dư ví demo</span><b className="num">{money(user.wallet_balance)}</b><small>Ví nội bộ phục vụ minh họa giao dịch, không phải tiền thật.</small></div><div className="sf-menu"><button onClick={loadOrders}><Package size={20}/> Đơn hàng của tôi <ArrowRight size={18}/></button>{user.role==='admin'&&<button onClick={()=>{setAdmin(true);setCheckout(null);close();window.scrollTo({top:0,behavior:'smooth'});}}><LayoutDashboard size={20}/> Quản trị cửa hàng <ArrowRight size={18}/></button>}<button onClick={async()=>{try{await api('/auth/logout',{method:'POST'});setUser(null);setAdmin(false);setCheckout(null);close();notify('Đã đăng xuất.');}catch(e){notify((e as Error).message);}}}><LogOut size={20}/> Đăng xuất</button></div></Modal>}
    {panel==='orders'&&<Modal title="Đơn hàng của tôi" onClose={close} wide>{busy&&!orders.length?<div className="sf-loading"><LoaderCircle className="spin"/> Đang tải đơn hàng…</div>:!orders.length?<EmptyState icon={<Package size={32}/>} title="Bạn chưa có đơn hàng nào" text="Cùng chọn một món quà đầu tiên nhé."/>:<div className="sf-orders">{orders.map(o=>{const steps=['pending','paid','shipping','completed'];const at=steps.indexOf(o.status);return <article className="sf-order" key={o.id}>
      <header><b className="mono">TJ-{String(o.number).padStart(5,'0')}</b><span className={'sf-status '+o.status}>{statusName[o.status]}</span><small>{date(o.created_at)}</small></header>
      {o.status!=='cancelled'&&<ol className="sf-track">{steps.filter(s=>s!=='paid'||o.payment_method==='wallet').map(s=><li key={s} className={steps.indexOf(s)<=at?'done':''}>{statusName[s]}</li>)}</ol>}
      {o.items.map(i=><div className="sf-line" key={i.product_id}><span>{i.name} × {i.quantity}</span><span className="num">{money(Number(i.unit_price)*i.quantity)}</span></div>)}
      <p className="sf-muted">{o.address.name} · {o.address.detail}</p>
      <footer><span>{o.payment_method==='wallet'?'Ví demo':'COD'} · <b className="num">{money(o.total)}</b></span>{o.payment_status==='refunded'&&<span className="sf-chip ok"><Check size={13}/>Đã hoàn tiền vào ví demo</span>}{o.status==='shipping'&&<span className="sf-muted">Cần hỗ trợ? Nhắn admin trong khung chat.</span>}{['pending','paid'].includes(o.status)&&<button className="sf-btn outline sm" disabled={busy} onClick={()=>cancelOrder(o)}>Hủy đơn</button>}</footer>
    </article>;})}</div>}{formError&&<p className="form-error">{formError}</p>}</Modal>}
    {panel==='notifications'&&<Modal title="Thông báo" onClose={close}>{!notifications.length?<EmptyState icon={<Bell size={30}/>} title="Chưa có thông báo mới." text="Toyjoy sẽ báo bạn khi có giảm giá, hàng về hoặc đơn hàng thay đổi."/>:<div className="sf-notes">{notifications.map(n=><div className={'sf-note-item'+(!n.read?' unread':'')} key={n.id}><span className="sf-note-dot" aria-hidden="true"/><div><b>{n.title}</b><p>{n.body}</p><small>{date(n.created_at)}</small></div></div>)}</div>}</Modal>}
    {panel==='about'&&<Modal title="Một chút về Toyjoy" onClose={close}><div className="sf-about-art"><ToyArt kind="bear"/></div><h3>Chơi vui, lớn khôn, mỗi ngày.</h3><p className="sf-desc">Toyjoy là cửa hàng đồ chơi minh họa cho đồ án môn Hệ quản trị cơ sở dữ liệu. Chúng mình xây dựng một không gian để ba mẹ chọn đồ chơi theo độ tuổi, sở thích và những điều bé muốn khám phá.</p><p className="sf-desc">Danh mục sử dụng ảnh sản phẩm thật từ MyKingdom và SpeedCubeShop, có liên kết nguồn trong từng sản phẩm; ảnh banner lấy từ Unsplash.</p></Modal>}
    {panel==='policy'&&<Modal title="Giao hàng & đổi trả" onClose={close}><div className="sf-policy"><h3>Giao hàng</h3><p>Bản đồ án áp dụng phí giao hàng 0đ và chưa kết nối đơn vị vận chuyển thực tế. Theo dõi trạng thái đơn trong tài khoản.</p><h3>Hủy đơn và hoàn ví demo</h3><p>Bạn có thể hủy khi đơn đang chờ xác nhận hoặc đã thanh toán nhưng chưa giao. Hệ thống hoàn tồn kho và số dư ví demo trong cùng một giao dịch.</p><h3>Dữ liệu minh họa</h3><p>Ví demo không phải tiền thật. Website chưa tích hợp cổng thanh toán, email hay SMS bên ngoài; thông báo được hiển thị trong hộp thư trên website.</p></div></Modal>}
    {toast&&<div className="sf-toast" role="status"><Check size={18}/><span>{toast}</span><button aria-label="Đóng thông báo" onClick={()=>setToast('')}><X size={16}/></button></div>}
  </>;
}
