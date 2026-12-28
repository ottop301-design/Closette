/* Clothing-type taxonomy — no stock garments or external inventory. */
(() => {
"use strict";
const grouped=[
["Oberteile",[
 ["T-Shirt","Tee|Basic Shirt|Oversize T-Shirt|Printshirt|Crop T-Shirt|Rundhalsshirt|V-Neck Shirt"],
 ["Top","Tanktop|Spaghettiträgertop|Crop Top|Bandeau|Camisole|Haltertop"],
 ["Langarmshirt","Longsleeve|Henley|Rollkragenshirt"],
 ["Poloshirt","Polo|Rugbyshirt"],
 ["Pullover","Strickpullover|Rollkragenpullover|Kaschmirpullover|Troyer|Pullunder|Feinstrickpullover"],
 ["Sweatshirt","Sweater|Crewneck|Fleecepullover"],
 ["Hoodie","Kapuzenpullover|Zip Hoodie|Kapuzenjacke"],
 ["Bluse & Hemd","Bluse|Hemd|Businesshemd|Flanellhemd|Seidenbluse|Leinenhemd|Oxfordhemd"],
 ["Strickjacke","Cardigan|Bolero|Strickmantel"],
 ["Body","Bodysuit|Langarmbody"]]],
["Jacken",[
 ["Jacke & Mantel","Jacke|Mantel|Winterjacke|Daunenjacke|Pufferjacke|Regenjacke|Windbreaker|Bomberjacke|Blouson|Jeansjacke|Lederjacke|Parka|Trenchcoat|Wollmantel|Fleecejacke|Softshelljacke|Steppjacke|Bikerjacke|Anorak|Cape"],
 ["Blazer","Sakko|Anzugjacke|Businessblazer"],
 ["Weste","Steppweste|Daunenweste|Anzugweste|Fleeceweste"]]],
["Unterteile",[
 ["Lange Hose","Stoffhose|Anzughose|Chino|Cargohose|Bundfaltenhose|Palazzohose|Cordhose|Lederhose|Leinenhose"],
 ["Jeans","Skinny Jeans|Straight Jeans|Wide Leg Jeans|Bootcut Jeans|Mom Jeans|Baggy Jeans|Flared Jeans|Boyfriend Jeans"],
 ["Kurze Hose","Shorts|Bermuda|Hotpants|Jeansshorts|Radlerhose|Chino Shorts|Sportshorts"],
 ["Jogginghose","Sweatpants|Jogger|Trainingshose|Track Pants"],
 ["Rock","Minirock|Midirock|Maxirock|Bleistiftrock|Faltenrock|Plisseerock|Jeansrock|Wickelrock|Skort"],
 ["Leggings","Yogahose|Tights|Sportleggings"],
 ["Strumpfhose","Feinstrumpfhose|Thermostrumpfhose|Netzstrumpfhose"]]],
["Kleider & Einteiler",[
 ["Kleid","Sommerkleid|Abendkleid|Cocktailkleid|Minikleid|Midikleid|Maxikleid|Wickelkleid|Strickkleid|Hemdblusenkleid|Slip Dress|Brautkleid|Partykleid"],
 ["Jumpsuit","Overall|Playsuit|Romper|Latzhose"],
 ["Anzug & Kostüm","Anzug|Hosenanzug|Kostüm|Zweiteiler|Co-Ord"]]],
["Schuhe",[
 ["Schuhe","Sneaker|Sportschuhe|Laufschuhe|Turnschuhe|Stiefel|Stiefeletten|Chelsea Boots|Boots|High Heels|Pumps|Sandalen|Pantoletten|Ballerinas|Loafer|Mokassins|Clogs|Hausschuhe|Flip-Flops|Espadrilles|Lederschuhe|Plateauschuhe"]]],
["Accessoires",[
 ["Schal","Tuch|Halstuch|Seidentuch|Loop|Stola|Bandana"],
 ["Tasche","Handtasche|Umhängetasche|Schultertasche|Crossbody|Clutch|Rucksack|Shopper|Tote Bag|Gürteltasche|Bauchtasche"],
 ["Mütze & Hut","Mütze|Hut|Beanie|Cap|Basecap|Bucket Hat|Baskenmütze|Sonnenhut|Stirnband"],
 ["Gürtel","Ledergürtel|Taillengürtel|Stoffgürtel"],
 ["Schmuck","Kette|Halskette|Ohrringe|Ring|Armband|Brosche|Uhr|Fußkettchen"],
 ["Brille","Sonnenbrille|Lesebrille"],
 ["Handschuhe","Fäustlinge|Lederhandschuhe"],
 ["Krawatte & Fliege","Krawatte|Fliege|Einstecktuch"],
 ["Accessoire","Haargummi|Scrunchie|Haarreif|Haarspange|Regenschirm"]]],
["Unterwäsche & Nachtwäsche",[
 ["Socken","Sneakersocken|Sportsocken|Kniestrümpfe|Strümpfe|Füßlinge"],
 ["BH","Bralette|Bügel-BH|Push-up BH|Bustier|Sport-BH"],
 ["Unterhose","Slip|Boxershorts|Boxer Briefs|Panty|String|Hipster"],
 ["Unterhemd","Unterziehtop|Thermounterwäsche"],
 ["Schlafanzug","Pyjama|Nachthemd|Morgenmantel|Bademantel"],
 ["Badebekleidung","Bikini|Badeanzug|Tankini|Badehose|Badeshorts"]]],
["Sport & Spezial",[
 ["Sportoberteil","Sportshirt|Funktionsshirt|Trainingsshirt|Trikot"],
 ["Sporthose","Trainingsshorts|Sporthose|Laufhose"],
 ["Sportjacke","Trainingsjacke|Laufjacke"],
 ["Arbeitskleidung","Arbeitsjacke|Arbeitshose|Uniform|Kittel|Schürze"],
 ["Sonstiges","Anderes Kleidungsstück"]]]
];
const groups=grouped.map(([g,cats])=>[g,cats.map(([c])=>c)]);
const entries=grouped.flatMap(([group,arr])=>arr.flatMap(([category,types])=>[...new Set([category,...types.split("|")])].map(name=>({name,category,group}))));
const normalized=s=>String(s??"").toLocaleLowerCase("de").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ß/g,"ss").replace(/[^a-z0-9]+/g," ").trim();
const matches=(q,s)=>normalized(q).split(" ").filter(Boolean).every(t=>normalized(s).includes(t));
function search(q,limit=24){
 const n=normalized(q);if(!n)return entries.filter(e=>e.name===e.category).slice(0,limit);
 return entries.filter(e=>matches(n,e.name+" "+e.category+" "+e.group)).sort((a,b)=>{
 const score=e=>normalized(e.name)===n?0:normalized(e.name).startsWith(n)?1:normalized(e.name).includes(n)?2:3;return score(a)-score(b)||a.name.localeCompare(b.name,"de");
 }).slice(0,limit);
}
const groupFor=c=>groups.find(g=>g[1].includes(c))?.[0]||"";
const filterOutfits=(outfits,kind,q)=>outfits.filter(o=>(kind==="all"||(o.kind||"studio")===kind)&&matches(q,o.name));
globalThis.ClosetteCatalog={groups,entries,search,normalized,matches,groupFor,filterOutfits};
})();
