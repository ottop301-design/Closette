/* Staging-only entry. Does not read the app's wardrobe/profile data. */
(()=>{
"use strict";
if(typeof window.NativeUpdate?.openAiLab!=="function")return;
function attach(){
  const target=document.getElementById("update-status")?.closest(".settings-card");
  if(!target||document.getElementById("closette-ai-lab"))return;
  const card=document.createElement("section");card.className="settings-card";card.id="closette-ai-lab";
  const title=document.createElement("h2");title.textContent="Lokale KI";
  const description=document.createElement("p");description.className="muted";description.textContent="Modelle einmalig einrichten oder verwalten. Deine Fotos bleiben auf dem Gerät.";
  const button=document.createElement("button");button.className="btn secondary";button.textContent="KI einrichten";button.addEventListener("click",()=>window.NativeUpdate.openAiLab());
  card.append(title,description,button);target.after(card);
}
const content=document.getElementById("content");if(!content)return;
new MutationObserver(attach).observe(content,{childList:true,subtree:true});attach();
})();
