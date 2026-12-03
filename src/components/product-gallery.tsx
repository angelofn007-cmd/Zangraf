'use client';
import Image from 'next/image';
import {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Expand,X} from 'lucide-react';
import type {Product} from '@/lib/products';
import {ProductVisual} from './product-card';

export function ProductGallery({product}:{product:Product}){
  const photos=[...new Set([product.imageUrl,...product.imageUrls??[]].filter((url):url is string=>!!url))];
  const [index,setIndex]=useState(0);
  const [expanded,setExpanded]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const selected=photos[index]??photos[0];
  useEffect(()=>{if(expanded&&!dialog.current?.open)dialog.current?.showModal();else if(!expanded&&dialog.current?.open)dialog.current?.close()},[expanded]);
  const move=(direction:number)=>setIndex(current=>(current+direction+photos.length)%photos.length);
  const many=photos.length>1;
  if(!photos.length)return <div className="zp-photo"><ProductVisual product={product}/></div>;
  return <div className="zp-gallery">
    <div className="zp-photo">
      <button type="button" className="zp-photo-open" onClick={()=>setExpanded(true)} aria-label={`Ampliar foto ${index+1} de ${product.name}`}>
        <Image key={selected} className="zp-photo-img" src={selected} alt={`${product.name} Zangraf, foto ${index+1}`} fill sizes="(max-width:900px) 92vw, 50vw" unoptimized={!selected.startsWith('/')} preload style={{objectFit:'contain'}}/>
        <span className="zp-photo-expand" aria-hidden="true"><Expand size={17}/></span>
      </button>
      {many&&<div className="zp-photo-nav"><button type="button" aria-label="Foto anterior" onClick={()=>move(-1)}><ChevronLeft size={18}/></button><span aria-live="polite"><span className="sr-only">Foto </span>{index+1} / {photos.length}</span><button type="button" aria-label="Próxima foto" onClick={()=>move(1)}><ChevronRight size={18}/></button></div>}
    </div>
    {many&&<div className="zp-thumbs" role="group" aria-label="Fotos do produto">{photos.map((src,i)=><button type="button" key={src} aria-label={`Ver foto ${i+1} de ${photos.length}`} aria-pressed={i===index} onClick={()=>setIndex(i)}><Image src={src} alt="" fill sizes="90px" unoptimized={!src.startsWith('/')} style={{objectFit:'cover'}}/></button>)}</div>}
    <dialog ref={dialog} className="zp-dialog" onCancel={()=>setExpanded(false)} onClose={()=>setExpanded(false)} onClick={event=>{if(event.target===event.currentTarget)setExpanded(false)}} onKeyDown={event=>{if(many&&event.key==='ArrowLeft')move(-1);if(many&&event.key==='ArrowRight')move(1)}} aria-label={`Fotos de ${product.name}`}>
      <div className="zp-dialog-photo"><Image src={selected} alt={`${product.name}, foto ${index+1}`} fill sizes="(max-width:900px) 96vw, 900px" unoptimized={!selected.startsWith('/')} style={{objectFit:'contain'}}/></div>
      <button type="button" className="zp-dialog-close" onClick={()=>setExpanded(false)} aria-label="Fechar"><X size={20}/></button>
      {many&&<div className="zp-photo-nav"><button type="button" aria-label="Foto anterior" onClick={()=>move(-1)}><ChevronLeft size={18}/></button><span>{index+1} / {photos.length}</span><button type="button" aria-label="Próxima foto" onClick={()=>move(1)}><ChevronRight size={18}/></button></div>}
    </dialog>
  </div>;
}
