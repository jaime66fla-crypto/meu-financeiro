'use strict';
(()=>{
const key='poupemais.local.v1', $=id=>document.getElementById(id), money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
let records=[], editing=null;

const bytes=n=>crypto.getRandomValues(new Uint8Array(n)), enc=new TextEncoder();
const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function pack(data){
  let s='';
  for(let i=0;i<data.length;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(s);
}
let snapshot, salt, secret, busy=false;
async function derive(password,salt){
  const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},base,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function read(box,k){
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unpack(box.iv)},k,unpack(box.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function save(){
  if(busy)return false;
  busy=true;
  document.body.inert=true;
  try{
    const iv=bytes(12);
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},secret,enc.encode(JSON.stringify(records)));
    const box={version:2,salt:pack(salt),iv:pack(iv),data:pack(new Uint8Array(data))};
    const next=JSON.stringify(box);
    if(localStorage.getItem(key)!==snapshot)throw Error();
    localStorage.setItem(key,next);
    snapshot=next;
    return true;
  }catch{
    alert('Não foi possível salvar. Verifique o espaço disponível e se outra aba alterou seus dados. Recarregue a página.');
    return false;
  }finally{busy=false;document.body.inert=false}
}
function lock(){document.body.hidden=true;location.reload()}
window.addEventListener('pageshow',e=>{if(e.persisted)lock()});
window.addEventListener('storage',e=>{if(e.key===key||e.key===null)lock()});
const gate=$('gate'), pass=$('password'), repeat=$('repeat'), error=$('login-error');
function init(){
  snapshot=localStorage.getItem(key);
  const box=JSON.parse(snapshot??'[]');
  const setup=Array.isArray(box);
  if(!crypto.subtle||(!setup&&box.version!==2))throw Error();
  $('login-title').textContent=setup?'Crie sua senha':'Boas-vindas de volta';
  $('login-copy').textContent=setup?
    'A senha protege os lançamentos neste navegador. Guarde-a bem, pois não há recuperação.':
    'Digite sua senha para acessar as finanças neste navegador.';
  $('confirm-label').hidden=!setup;
  repeat.required=setup;
  pass.autocomplete=setup?'new-password':'current-password';
  $('enter').textContent=setup?'Criar senha e entrar':'Entrar';
  $('enter').disabled=false;
  gate.onsubmit=async e=>{
    e.preventDefault();
    if($('enter').disabled)return;
    if(setup&&pass.value!==repeat.value){error.textContent='As senhas não coincidem.';repeat.focus();return}
    $('enter').disabled=true;
    error.textContent='Aguarde…';
    try{
      salt=setup?bytes(16):unpack(box.salt);
      secret=await derive(pass.value,salt);
      records=setup?box:await read(box,secret);
      if(!Array.isArray(records)||!records.every(valid))throw Error();
      if(setup&&!(await save()))throw Error();
    }catch{
      secret=null;
      error.textContent=setup?'Não foi possível proteger os dados. Os lançamentos foram preservados.':'Senha incorreta ou dados danificados.';
      $('enter').disabled=false;
      pass.focus();pass.select();return;
    }
    gate.reset();
    $('login').remove();
    $('logout').onclick=lock;
    start();
    document.body.classList.remove('locked');
    $('conteudo').focus();
  };
}
try{init()}catch{error.textContent='Não foi possível abrir o armazenamento local. Verifique as permissões do navegador.'}
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function valid(r){return r&&typeof r.id==='string'&&['income','expense'].includes(r.type)&&typeof r.description==='string'&&r.description.length>0&&r.description.length<=100&&typeof r.category==='string'&&r.category.length<=60&&Number.isSafeInteger(r.cents)&&r.cents>0&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&!Number.isNaN(Date.parse(r.date+'T12:00:00'))}

function start(){
function render(){const rows=records.filter(r=>r.date.slice(0,7)===$('month').value), inc=rows.filter(r=>r.type==='income').reduce((s,r)=>s+r.cents,0), exp=rows.filter(r=>r.type==='expense'&&r.includedInCash!==true).reduce((s,r)=>s+r.cents,0);$('balance').textContent=money.format((inc-exp)/100);$('income').textContent=money.format(inc/100);$('expense').textContent=money.format(exp/100);const prior=rows.filter(r=>r.type==='expense'&&r.includedInCash===true).reduce((s,r)=>s+r.cents,0);
$('expense').nextElementSibling.textContent=prior?'Já descontado do caixa: '+money.format(prior/100):'Saídas no período';
$('balance').previousElementSibling.textContent=prior?'Saldo previsto':'Saldo do mês';
$('income').previousElementSibling.textContent=prior?'Caixa e entradas':'Receitas';
$('expense').previousElementSibling.textContent=prior?'A descontar':'Despesas';
const shown=rows.filter(r=>$('filter').value==='all'||r.type===$('filter').value).sort((a,b)=>b.date.localeCompare(a.date));$('list').innerHTML=shown.length?shown.map(r=>`<div class="entry"><div><strong>${escapeText(r.description)}</strong><small>${escapeText(r.category||'Sem categoria')}${r.includedInCash===true?' · Já descontado do caixa':''} · ${r.date.split('-').reverse().join('/')}</small></div><span class="value ${r.type}">${r.type==='income'?'+':'−'} ${money.format(r.cents/100)}</span><div class="row-actions"><button data-edit="${escapeText(r.id)}">Editar</button> <button data-delete="${escapeText(r.id)}">Excluir</button></div></div>`).join(''):'<div class="empty">Nenhum lançamento neste período. Adicione o primeiro para começar.</div>'}
function openForm(r){editing=r?.id||null;$('form').reset();$('formTitle').textContent=r?'Editar lançamento':'Novo lançamento';$('date').value=r?.date||today();$('type').value=r?.type||'expense';$('description').value=r?.description||'';$('category').value=r?.category||'';$('amount').value=r?r.cents/100:'';$('dialog').showModal()}
$('month').value=today().slice(0,7);$('new').onclick=()=>openForm();$('close').onclick=$('cancel').onclick=()=>$('dialog').close();$('month').onchange=$('filter').onchange=render;
$('form').onsubmit=async e=>{e.preventDefault();const r={...records.find(item=>item.id===editing),id:editing||crypto.randomUUID(),type:$('type').value,description:$('description').value.trim(),category:$('category').value.trim(),cents:Math.round(Number($('amount').value)*100),date:$('date').value};if(r.type!=='expense'||r.date.slice(0,7)!==records.find(item=>item.id===editing)?.date.slice(0,7))delete r.includedInCash;if(!valid(r)){alert('Confira os dados do lançamento.');return}const before=records.slice();records=editing?records.map(x=>x.id===editing?r:x):[...records,r];if(!(await save())){records=before;return}$('month').value=r.date.slice(0,7);$('dialog').close();render()};
$('list').onclick=async e=>{const edit=e.target.dataset.edit,del=e.target.dataset.delete;if(edit){const r=records.find(x=>x.id===edit);if(r)openForm(r)}if(del&&confirm('Excluir este lançamento?')){const before=records.slice();records=records.filter(x=>x.id!==del);if(!(await save()))records=before;render()}};
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({format:'poupemais',version:1,records},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='poupemais-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('import').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>5000000)throw Error('Arquivo grande demais');const x=JSON.parse(await f.text());if(!['poupemais','poupemais-add'].includes(x.format)||x.version!==1||!Array.isArray(x.records)||!x.records.every(valid)||new Set(x.records.map(r=>r.id)).size!==x.records.length)throw Error('Arquivo inválido');if(x.format==='poupemais-add'){
  const ids=new Set(records.map(r=>r.id));
  const incoming=x.records.filter(r=>!ids.has(r.id));
  if(!incoming.length)return alert('Todos os itens deste arquivo já foram importados.');
  if(!confirm('Adicionar '+incoming.length+' lançamentos sem substituir os atuais? Itens digitados manualmente podem se repetir.'))return;
  const old=records;
  records=records.concat(incoming);
  if(!(await save()))records=old;
  else alert(incoming.length+' lançamentos adicionados.');
  render();
  return;
}
if(!confirm('A importação substituirá os lançamentos deste navegador. Continuar?'))return;const before=records;records=x.records;if(!(await save()))records=before;render()}catch(err){alert('Não foi possível importar a cópia: '+err.message)}finally{e.target.value=''}};
render();


}
})();