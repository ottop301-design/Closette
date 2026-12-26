/* ImageNet classifier, restricted to meaningful clothing labels. Scores are
   suggestions, not brand recognition or a guarantee of garment type. */
(()=>{
"use strict";
const map={
 "apron":["Arbeitskleidung","Schürze"],"backpack":["Tasche","Rucksack"],"bikini":["Badebekleidung","Bikini"],"bolo tie":["Krawatte & Fliege","Krawatte"],"bow tie":["Krawatte & Fliege","Fliege"],"brassiere":["BH","BH"],"bulletproof vest":["Weste","Weste"],"cardigan":["Strickjacke","Cardigan"],"cloak":["Jacke & Mantel","Mantel"],"cowboy boot":["Schuhe","Stiefel"],"cowboy hat":["Mütze & Hut","Hut"],"fur coat":["Jacke & Mantel","Mantel"],"hoopskirt":["Rock","Rock"],"jean":["Jeans","Jeans"],"jersey":["T-Shirt","T-Shirt"],"kimono":["Jacke & Mantel","Kimono"],"lab coat":["Jacke & Mantel","Mantel"],"maillot":["Badebekleidung","Badebekleidung"],"miniskirt":["Rock","Minirock"],"overskirt":["Rock","Rock"],"pajama":["Schlafanzug","Pyjama"],"poncho":["Jacke & Mantel","Poncho"],"purse":["Tasche","Handtasche"],"running shoe":["Schuhe","Sneaker"],"sandal":["Schuhe","Sandalen"],"sock":["Socken","Socken"],"suit":["Blazer","Blazer"],"sunglass":["Brille","Sonnenbrille"],"sunglasses":["Brille","Sonnenbrille"],"sweatshirt":["Sweatshirt","Sweatshirt"],"swimming trunks":["Badebekleidung","Badehose"],"trench coat":["Jacke & Mantel","Jacke"],"vestment":["Kleid","Kleid"],"Windsor tie":["Krawatte & Fliege","Krawatte"]
};
let promise=null;
async function predict(photo){
 if(!promise)promise=ClosetteLocalAI.make("ImageClassifier","ai-type.png",{maxResults:20,scoreThreshold:.01}).catch(e=>{promise=null;throw e});
 const engine=await promise,img=new Image();img.src=photo;await img.decode();
 const canvas=document.createElement("canvas");canvas.width=canvas.height=256;const ctx=canvas.getContext("2d");ctx.fillStyle="#e9e9e9";ctx.fillRect(0,0,256,256);
 const factor=Math.min(236/img.naturalWidth,236/img.naturalHeight),w=img.naturalWidth*factor,h=img.naturalHeight*factor;ctx.drawImage(img,(256-w)/2,(256-h)/2,w,h);
 const classes=engine.classify(canvas).classifications.flatMap(c=>c.categories);
 const grouped=new Map();
 for(const c of classes){const match=map[c.categoryName];if(!match)continue;
  const prev=grouped.get(match[0]);if(prev){prev.score+=c.score;if(c.score>prev.best){prev.type=match[1];prev.best=c.score}}else grouped.set(match[0],{category:match[0],type:match[1],score:c.score,best:c.score});
 }
 return [...grouped.values()].sort((a,b)=>b.score-a.score).slice(0,3).filter(c=>c.score>=.055);
}
globalThis.ClosetteGarmentType={predict};
})();
