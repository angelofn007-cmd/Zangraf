'use client';
import {useRef, useState} from 'react';
import {Plus, Star, Trash2} from 'lucide-react';

async function preparePhoto(file: File): Promise<Blob> {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error(`${file.name}: use JPG, PNG ou WebP.`);
  if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name}: o limite é 25 MB por foto.`);
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(bitmap.width*scale)); canvas.height = Math.max(1,Math.round(bitmap.height*scale));
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Não foi possível preparar a foto.');
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Não foi possível preparar a foto.')),'image/webp',0.88));
    if(blob.size>3*1024*1024) throw new Error(`${file.name}: escolha uma foto menor.`);
    return blob;
  } finally { bitmap.close(); }
}

export function ProductPhotoEditor({photos,disabled,onChange,onBusy}:{photos:string[];disabled:boolean;onChange:(photos:string[])=>void;onBusy:(busy:boolean)=>void}) {
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [progress,setProgress] = useState('');
  const [error,setError] = useState('');
  const [dragging,setDragging] = useState(false);
  const busy = !!progress;
  async function addFiles(files: File[]) {
    if(disabled||lock.current||!files.length)return;
    if(files.length+photos.length>12){setError('A galeria aceita até 12 fotos. Remova uma foto ou selecione menos arquivos.');return;}
    lock.current=true;onBusy(true);setError('');
    const next=[...photos];const failures:string[]=[];
    try {
      for(let i=0;i<files.length;i++){
        setProgress(`Enviando foto ${i+1} de ${files.length}…`);
        try {
          const body=await preparePhoto(files[i]);
          const response=await fetch('/api/admin/produtos/fotos',{method:'POST',headers:{'Content-Type':'image/webp'},body});
          const data=await response.json();
          if(!response.ok)throw new Error(data.message||'Não foi possível enviar a foto.');
          next.push(data.url);onChange([...next]);
        }catch(e){failures.push(e instanceof Error?e.message:`Não foi possível enviar ${files[i].name}.`);}
      }
      setError(failures.join(' '));
    }finally{lock.current=false;setProgress('');onBusy(false);}
  }
  function move(index:number,target:number){const next=[...photos];const [photo]=next.splice(index,1);next.splice(target,0,photo);onChange(next);}
  // Só as fotos: a primeira é a principal (estrela para trocar), a lixeira remove e o quadrado "+" adiciona
  // (clicando ou arrastando fotos para qualquer parte do quadro).
  return <fieldset className={`aw-photos ${dragging?'is-dragging':''}`} disabled={disabled||busy} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDragging(false)}} onDrop={e=>{e.preventDefault();setDragging(false);void addFiles(Array.from(e.dataTransfer.files))}}>
    <legend>Fotos</legend>
    {error&&<p role="alert" className="aw-message aw-error">{error}</p>}
    <div className="aw-photo-grid">{photos.map((photo,index)=><div className={'aw-photo-card'+(index===0?' is-main':'')} key={photo}>
      <img src={photo} alt={`Foto ${index+1} do produto`} />
      {index===0&&<span className="aw-photo-main">Principal</span>}
      <div className="aw-photo-actions">
        {index>0&&<button type="button" title="Tornar principal" aria-label={`Tornar a foto ${index+1} principal`} disabled={disabled||busy} onClick={()=>move(index,0)}><Star size={16}/></button>}
        <button type="button" title="Remover" aria-label={`Remover foto ${index+1}`} disabled={disabled||busy} onClick={()=>onChange(photos.filter((_,i)=>i!==index))}><Trash2 size={16}/></button>
      </div>
    </div>)}
      {photos.length<12&&<button type="button" className="aw-photo-add" onClick={()=>input.current?.click()} aria-label="Adicionar fotos">{busy?<span>{progress}</span>:<><Plus size={28}/><span>Adicionar</span></>}</button>}
    </div>
    {/* Fora do botão: o nome do botão (aria-label) esconderia o andamento do leitor de tela. */}
    <p className="sr-only" role="status" aria-live="polite">{progress}</p>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e=>{void addFiles(Array.from(e.target.files??[]));e.target.value=''}}/>
  </fieldset>;
}
