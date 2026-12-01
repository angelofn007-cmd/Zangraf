const test=require('node:test');const assert=require('node:assert/strict');const load=require('./load-ts.cjs');const {indexedDB}=require('fake-indexeddb');global.indexedDB=indexedDB;
const projects=load('src/lib/layout-projects.ts');
projects.setProjectOwner('conta-a');
function sample(){return {id:crypto.randomUUID(),name:'Meu projeto',updatedAt:new Date().toISOString(),cartItemId:'carrinho-1',photos:[{id:'foto',name:'foto.png',blob:new Blob(['imagem'],{type:'image/png'})}],spreads:[{id:'pagina',layout:'dupla',slots:[{photoId:'foto',x:25,y:75},{photoId:'foto',x:50,y:50}]}]};}
test('Projeto salvo pode ser reaberto com fotos e enquadramento',async()=>{const p=sample();await projects.saveProject(p);const loaded=await projects.loadProject(p.id);assert.equal(loaded.name,p.name);assert.equal(await loaded.photos[0].blob.text(),'imagem');assert.equal(loaded.spreads[0].slots[0].x,25);});
test('Atualizar projeto existente não cria outra cópia',async()=>{const p=sample();const first=await projects.saveProjectRevision(p);await projects.saveProject({...first.project,name:'Nome atualizado'});const all=await projects.listProjects();assert.equal(all.filter(i=>i.id===p.id).length,1);assert.equal((await projects.loadProject(p.id)).name,'Nome atualizado');});
test('Alteração concorrente vira cópia de recuperação e preserva o projeto original',async()=>{const p=sample();await projects.saveProjectRevision(p);const stale=await projects.saveProjectRevision({...p,name:'Outra aba'});assert.equal(stale.conflict,true);assert.notEqual(stale.project.id,p.id);assert.equal(stale.project.recoveryOf,p.id);assert.equal((await projects.loadProject(p.id)).name,'Meu projeto');});
test('Duplicar projeto gera novos IDs e não herda vínculo do carrinho',()=>{const p=sample();const copy=projects.copyProject(p);assert.notEqual(copy.id,p.id);assert.notEqual(copy.spreads[0].id,p.spreads[0].id);assert.equal(copy.cartItemId,undefined);copy.spreads[0].slots[0].x=80;assert.equal(p.spreads[0].slots[0].x,25);});
test('Remover foto limpa todas as referências sem alterar original',()=>{const p=sample();const next=projects.removePhoto(p,'foto');assert.equal(next.photos.length,0);assert.ok(next.spreads[0].slots.every(s=>s.photoId===null));assert.equal(p.photos.length,1);assert.equal(p.spreads[0].slots[0].photoId,'foto');});
test('Duplicar lâmina mantém enquadramento e permite edição independente',()=>{const p=sample();const next=projects.duplicateSpread(p,0);assert.equal(next.spreads.length,2);assert.equal(next.spreads[1].slots[0].y,75);next.spreads[1].slots[0].x=100;assert.equal(next.spreads[0].slots[0].x,25);assert.equal(p.spreads.length,1);});
test('Não permite remover a última lâmina e respeita limite de duplicação',()=>{const p=sample();assert.throws(()=>projects.removeSpread(p,0));const expanded=projects.duplicateSpread(p,0);assert.equal(projects.removeSpread(expanded,0).spreads.length,1);assert.throws(()=>projects.duplicateSpread({...p,spreads:Array.from({length:60},()=>p.spreads[0])},0));});

test('Projeto é excluído 5 dias depois da última alteração e mostra quantos dias faltam',()=>{
 const {projectExpiresAt,projectDaysLeft,PROJECT_LIFETIME_DAYS,createProject}=require('./load-ts.cjs')('src/lib/layout-projects.ts');
 const day=864e5,created=Date.parse('2026-11-10T12:00:00Z');
 const p={createdAt:new Date(created).toISOString()};
 assert.equal(PROJECT_LIFETIME_DAYS,5);
 assert.equal(projectExpiresAt(p),created+5*day);
 assert.equal(projectDaysLeft(p,created),4);
 assert.equal(projectDaysLeft(p,created+4.5*day),0);
 assert.equal(projectDaysLeft(p,created+6*day),0);
 assert.equal(projectExpiresAt({}),undefined);
 const edited={createdAt:new Date(created).toISOString(),updatedAt:new Date(created+3*day).toISOString()};
 assert.equal(projectExpiresAt(edited),created+8*day,'editar renova o prazo');
 assert.equal(projectDaysLeft(edited,created+4.5*day),3);
 assert.ok(createProject().createdAt,'projeto novo já nasce com data de criação');
});

test('Sem login nada é salvo nem listado',async()=>{projects.setProjectOwner(null);try{await assert.rejects(projects.saveProject(sample()),/Entre na sua conta/);assert.deepEqual(await projects.listProjects(),[]);}finally{projects.setProjectOwner('conta-a');}});
test('Cada conta só vê e abre os próprios álbuns',async()=>{const p=sample();await projects.saveProject(p);projects.setProjectOwner('conta-b');try{assert.equal(await projects.loadProject(p.id),undefined);assert.ok(!(await projects.listProjects()).some(i=>i.id===p.id));const copy=await projects.saveProjectRevision({...p,revision:1});assert.notEqual(copy.project.id,p.id);assert.equal(copy.project.ownerId,'conta-b');}finally{projects.setProjectOwner('conta-a');}assert.equal((await projects.loadProject(p.id)).ownerId,'conta-a');});
