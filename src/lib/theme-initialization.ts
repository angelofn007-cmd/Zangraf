// Runs before paint so a saved night preference also survives full page loads.
export const themeBootScript = `(function(){try{var t=localStorage.getItem('zangraf-theme');if(!t&&localStorage.getItem('zangraf-studio-night-v1')==='true')t='dark';document.documentElement.dataset.theme=t==='dark'?'dark':'light'}catch(e){}})()`;


/**
 * crypto.randomUUID só existe em endereço seguro (https ou o próprio computador). Aberto pelo IP da rede
 * (celular no mesmo Wi-Fi, http://172.20.10.2:3000) ele não existe e o diagramador quebrava ao criar o álbum.
 * Este substituto usa crypto.getRandomValues (disponível em qualquer endereço) e gera o mesmo formato (UUID v4).
 */
export const randomUuidBootScript = `(function(){try{var c=window.crypto;if(!c||typeof c.randomUUID==='function'||typeof c.getRandomValues!=='function')return;var f=function(){var b=c.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;var h=[];for(var i=0;i<16;i++)h.push((b[i]+256).toString(16).slice(1));return h.slice(0,4).join('')+'-'+h.slice(4,6).join('')+'-'+h.slice(6,8).join('')+'-'+h.slice(8,10).join('')+'-'+h.slice(10).join('')};try{Object.defineProperty(c,'randomUUID',{value:f,configurable:true,writable:true})}catch(e){c.randomUUID=f}}catch(e){}})()`;
