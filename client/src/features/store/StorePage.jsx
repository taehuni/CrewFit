import {useEffect,useState} from 'react';
import {Link,useSearchParams} from 'react-router';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../auth/index.js';
import {api} from '../../shared/api.js';
import {PartnersPage} from '../partners/index.js';
import {safeMealReturn} from '../coach/mealReturn.js';
import './store.css';
import './store-catalog-polish.css';
const money=n=>Number(n).toLocaleString('ko-KR')+'원';
const themes={foods:['닭가슴살','오트밀','견과','두부','잡곡밥'],equipment:['요가매트','덤벨','러닝','폼롤러','밴드']};
function ProductImage({product}){
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[product.images[0]]);
 return <div className="store-product-photo">{failed?<span>사진을 불러오지 못했어요</span>:<img src={product.images[0]} alt={product.name} loading="lazy" onError={()=>setFailed(true)}/>}</div>;
}
export default function StorePage(){
 const {token}=useAuth();const [params,setParams]=useSearchParams();
 const category=['equipment','facilities'].includes(params.get('category'))?params.get('category'):'foods';
 const q=params.get('q')||'',facilities=category==='facilities',fromMeal=params.get('source')==='meal';
 const mealReturn=safeMealReturn(params.get('meal_return'));
 const [draft,setDraft]=useState(q);
 const requestedLimit=Number(params.get('limit'));
 const limit=Number.isSafeInteger(requestedLimit)&&requestedLimit>=12?requestedLimit:12;
 useEffect(()=>setDraft(q),[category,q]);
 const catalog=useQuery({queryKey:['store-products-v2',category,q],queryFn:()=>api('/store/products?'+new URLSearchParams({category,q}),{token}),enabled:!!token&&!facilities,staleTime:300000,retry:false});
 function search(value){setParams(previous=>{const next=new URLSearchParams(previous);value?next.set('q',value):next.delete('q');next.delete('limit');return next;});}
 function retryCatalog(){if(!catalog.isFetching)return catalog.refetch({cancelRefetch:false});}
 const products=catalog.data?.products||[];
 return <div className="store-page"><header className="page-head"><div><h1>스토어</h1><p>식품과 운동용품의 구성·가격을 비교해 보세요.</p></div><Link to="/meals">내 식단 기록 ↗</Link></header>
 <nav className="store-tabs" aria-label="스토어 카테고리">{[['foods','식품'],['equipment','운동용품'],['facilities','운동시설 체험']].map(([id,name])=><button key={id} aria-pressed={category===id} onClick={()=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('category',id);next.delete('q');next.delete('limit');return next;})}>{name}</button>)}</nav>
 {fromMeal&&<nav className="store-meal-return" aria-label="식단으로 돌아가기"><Link to={mealReturn}><span aria-hidden="true">← </span>보던 식단으로 돌아가기</Link></nav>}
 {facilities?<PartnersPage embedded/>:<>
 <section className="store-foods store-catalog-polished"><div className="store-discovery"><form className="store-search-form" onSubmit={e=>{e.preventDefault();search(draft.trim());}}><label className="store-search"><span>{category==='foods'?'식품 검색':'운동용품 검색'}</span><input type="search" maxLength={80} placeholder="찾고 싶은 상품을 입력하세요" value={draft} onChange={e=>setDraft(e.target.value)}/></label><button className="btn btn-primary">검색</button></form></div>
 <p className="store-catalog-notice">상품 정보만 제공해요. 주문·결제·판매처 이동은 지원하지 않으며, 상세에서 상품명을 복사할 수 있어요.</p>
 <div className="store-filters" aria-label="상품 빠른 검색"><button aria-pressed={!q} onClick={()=>search('')}>추천 상품</button>{themes[category].map(name=><button key={name} aria-pressed={q===name} onClick={()=>search(name)}>{name}</button>)}</div>
 <div className="store-results-heading"><h2>{q?`‘${q}’ 검색 결과`:'추천 상품'}</h2><span className="store-live-badge">오너클랜 상품</span></div>
 {catalog.isPending?<div className="store-empty" role="status">상품 사진과 가격을 불러오고 있어요…</div>:catalog.isError?<div className="store-empty" role="alert"><h3>상품을 불러오지 못했어요.</h3><p>{catalog.error.message}</p><button className="btn btn-primary" disabled={catalog.isFetching} onClick={retryCatalog}>{catalog.isFetching?'불러오는 중…':'다시 시도'}</button></div>:<><p className="store-count" role="status">{products.length}개 상품{catalog.data?.updatedAt&&` · ${new Date(catalog.data.updatedAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})} 확인`}</p><div className="store-grid store-live-grid">{products.slice(0,limit).map(product=><article className="store-card store-live-card" key={product.id}><Link className="store-product-open" to={`/store/products/${product.id}?${params.toString()}`} aria-label={product.name+' 상세 보기'}><ProductImage product={product}/><div className="store-card-body"><span className="store-tag">{product.category.split('>').slice(-1)}</span><h3>{product.name}</h3><p className="store-product-price">{money(product.price)}</p><small>공급처 조회 가격 · 배송비 별도</small><span className="store-product-more">상품 살펴보기 ↗</span></div></Link></article>)}</div>{!products.length&&<div className="store-empty"><h3>조건에 맞는 상품이 없어요.</h3><p>{q?'다른 검색어나 추천 상품을 확인해 보세요.':'다시 불러오거나 다른 검색어로 찾아보세요.'}</p><button className="btn btn-ghost" disabled={catalog.isFetching} onClick={()=>q?search(''):retryCatalog()}>{catalog.isFetching?'불러오는 중…':q?'추천 상품 보기':'다시 불러오기'}</button></div>}{products.length>limit&&<button className="btn btn-ghost store-load-more" onClick={()=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('limit',String(Math.min(products.length,limit+12)));return next;},{replace:true})}>상품 더 보기</button>}</>}
 <p className="store-footnote">오너클랜에서 제공하는 상품 정보예요. 표시 가격은 최종 결제 금액이 아니며, 옵션·수량·배송 조건에 따라 달라질 수 있어요.</p></section></>}

 </div>;
}
