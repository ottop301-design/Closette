module.exports=async data=>{
  window.ClosetteLocalAI={unpack:async()=>new TextEncoder().encode(JSON.stringify(data))};ClosetteAvatar.installHumanMesh(data);
  const make=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
  const tee=back=>{const c=make(520,510),g=c.getContext('2d');
   g.beginPath();g.moveTo(187,30);g.lineTo(140,46);g.lineTo(30,98);g.lineTo(10,186);g.lineTo(127,221);g.lineTo(145,172);g.lineTo(143,478);g.quadraticCurveTo(260,495,377,478);g.lineTo(375,172);g.lineTo(393,221);g.lineTo(510,186);g.lineTo(490,98);g.lineTo(380,46);g.lineTo(333,30);g.quadraticCurveTo(260,back?80:113,187,30);g.closePath();g.clip();
   const grad=g.createLinearGradient(0,0,520,510);grad.addColorStop(0,'#1c373b');grad.addColorStop(.4,'#36575c');grad.addColorStop(1,'#213d40');g.fillStyle=grad;g.fillRect(0,0,520,510);
   g.strokeStyle='#93b4af';g.lineWidth=5;g.beginPath();g.moveTo(14,183);g.lineTo(126,213);g.moveTo(394,213);g.lineTo(506,183);g.stroke();g.strokeStyle='#132a2c';g.lineWidth=4;g.beginPath();g.moveTo(145,466);g.quadraticCurveTo(260,480,375,466);g.stroke();
   if(!back){g.fillStyle='#efe6d0';g.font='bold 54px Arial';g.textAlign='center';g.fillText('C L',260,230);g.fillRect(208,242,104,4)}else{g.fillStyle='#d5c7a6';g.font='bold 25px Arial';g.textAlign='center';g.fillText('BACK',260,142)}
   return c.toDataURL('image/png')};
  const pants=back=>{const c=make(420,720),g=c.getContext('2d');
   g.beginPath();g.moveTo(66,22);g.lineTo(354,22);g.quadraticCurveTo(382,87,368,199);g.lineTo(328,704);g.lineTo(224,704);g.lineTo(207,252);g.lineTo(190,704);g.lineTo(85,704);g.lineTo(43,195);g.quadraticCurveTo(39,73,66,22);g.closePath();g.clip();
   const grad=g.createLinearGradient(0,0,420,0);grad.addColorStop(0,'#29415b');grad.addColorStop(.24,'#526e86');grad.addColorStop(.5,'#2e465d');grad.addColorStop(.76,'#526e86');grad.addColorStop(1,'#253c52');g.fillStyle=grad;g.fillRect(0,0,420,720);
   g.strokeStyle='#b8ab80';g.lineWidth=2;g.beginPath();g.moveTo(77,42);g.lineTo(82,690);g.moveTo(343,42);g.lineTo(335,690);g.moveTo(206,46);g.lineTo(207,220);g.stroke();
   g.strokeStyle='#263a4d';g.lineWidth=4;g.strokeRect(70,23,281,40);
   if(back){g.strokeStyle='#b5aa82';g.lineWidth=3;g.strokeRect(90,79,80,74);g.strokeRect(248,79,80,74)}else{g.strokeStyle='#a5a18e';g.lineWidth=3;g.beginPath();g.moveTo(70,75);g.quadraticCurveTo(91,150,155,150);g.moveTo(350,75);g.quadraticCurveTo(330,150,265,150);g.stroke()}
   return c.toDataURL('image/png')};
  const rec=photo=>({photo,original:photo,cutout:photo,useCutout:true,captureMode:'flat'});
  const top={id:'shirt',category:'T-Shirt',name:'Testshirt',color:'#36575c',...rec(tee(false)),garmentViews:{back:rec(tee(true))}};
  const bottom={id:'jeans',category:'Jeans',name:'Testjeans',color:'#526e86',...rec(pants(false)),garmentViews:{back:rec(pants(true))}};
  const start=performance.now(),[t,b]=await Promise.all([ClosetteGarmentViews.compose(top,'top','tee'),ClosetteGarmentViews.compose(bottom,'bottom','pants')]);
  const noBack=await ClosetteGarmentViews.compose({...top,garmentViews:{}},'top','tee');
  const garments={top:{id:'shirt',kind:'tee',color:top.color,style:'T-Shirt',photo:t.photo,multi:true,textured6:true,fittedUV:true,viewFlags:t.flags,shapeHint:t.shapeHint},bottom:{id:'jeans',kind:'pants',color:bottom.color,style:'Jeans',photo:b.photo,multi:true,textured6:true,fittedUV:true,viewFlags:b.flags,shapeHint:b.shapeHint}};
  window.demo={garments,noBack,profiles:[{gender:'female',measures:{height:164,weight:55}},{gender:'male',measures:{height:176,weight:74}},{gender:'male',measures:{height:172,weight:112}}]};
  return {top:{flags:t.flags,hint:t.shapeHint},bottom:{flags:b.flags,hint:b.shapeHint},noBack:{flags:noBack.flags,estimated:noBack.estimated},prepMs:Math.round(performance.now()-start)};
 };
