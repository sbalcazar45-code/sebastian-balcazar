// Uso: node export_led.cjs still <t> <salida.png>   |   node export_led.js frames <dir> <fps>
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
(async()=>{
  const [mode,a,b]=process.argv.slice(2);
  const br=await chromium.launch();const p=await br.newPage();
  await p.goto('http://localhost:8766/logo/exportar_contenido.html');
  await p.evaluate(()=>window.ready);
  const save=(f,d)=>fs.writeFileSync(f,Buffer.from(d.split(',')[1],'base64'));
  if(mode==='still'){save(b,await p.evaluate(t=>frame(t,true),+a));}
  else{const fps=+b||30;fs.mkdirSync(a,{recursive:true});
    for(let i=0;i<20*fps;i++){save(path.join(a,`f${String(i).padStart(4,'0')}.png`),await p.evaluate(t=>frame(t,false),i/fps));}}
  await br.close();
})();
