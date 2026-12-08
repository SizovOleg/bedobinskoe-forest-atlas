"use strict";
(() => {
  const data = window.BEDOBA;
  const el = id => document.getElementById(id);
  const fmt = (n, digits = 0) => new Intl.NumberFormat("ru-RU", {maximumFractionDigits: digits}).format(n);
  const keys = Object.keys(data.owners);
  const historic = new Set(["link", "blzu", "new", "kli"]);
  const official = "https://pub.fgislk.gov.ru/map/geo/map_api/layer/attributesinfo?layer_code=CLEARCUT&object_id=";
  const sumVolume = m => m.volume + m.probableVolume;
  const sumArea = m => m.area + m.probable;
  const priceArea = m => m.priced + m.probablePriced;
  const textVolume = m => priceArea(m) > 0 ? fmt(sumVolume(m)/1000,1) : sumArea(m) > 0 ? "н/д" : "н/о";
  const ratio = (x,total) => total ? fmt(100*x/total,1)+" %" : "н/д";
  const create = (tag, text) => {const node=document.createElement(tag);node.textContent=text;return node;};
  function ownerName(key) {
    const [name, affiliation] = data.owners[key];
    return affiliation.split(" · ")[0] === "Сегежа" ? create("strong",name) : document.createTextNode(name);
  }
  function link(label, url) {
    const node=create("a",label);node.href=url;node.target="_blank";node.rel="noopener noreferrer";return node;
  }
  for (const k of keys) {
    const meta=data.owners[k];
    el("owner").add(new Option(meta[0], k));
    if(meta[3].length) {
      const item=create("li",meta[0]+". "+meta[2]+" ");
      meta[3].forEach((url,i)=>item.append(link("Источник "+(i+1),url)," "));
      el("sources").append(item);
    }
  }
  const map=L.map("map",{scrollWheelZoom:true,attributionControl:false,preferCanvas:true});
  const boundary=L.geoJSON(data.boundary,{interactive:false,style:{weight:1.6,color:"#879b86",fillColor:"#dfe8d6",fillOpacity:.65}}).addTo(map);
  const group=L.featureGroup().addTo(map);
  const cache=new Map(),pending=new Map();
  const qgrid=L.layerGroup().addTo(map), standLayer=L.layerGroup().addTo(map);
  map.createPane("bedobaStands").style.zIndex="410";
  window.putBedobaStands=(q,items)=>cache.set(q,items);
  function loadScript(name) {
    if(!pending.has(name)) pending.set(name,new Promise((resolve,reject)=>{
      const tag=document.createElement("script");tag.src="data/q/"+name+".js";tag.onload=resolve;
      tag.onerror=()=>{pending.delete(name);tag.remove();reject(new Error("Не удалось загрузить данные карты"));};
      document.head.append(tag);
    }));
    return pending.get(name);
  }
  async function quarters() {
    if(!window.BEDOBA_QUARTERS) await loadScript("bedoba_quarters");
    return window.BEDOBA_QUARTERS;
  }
  const fields={number:"Учётный номер",square:"Площадь, га",timber_stock:"Средний запас, м³/га",tree_species:"Преобладающая порода",age_group:"Группа возраста",taxation_date:"Год таксации",forest_land_type:"Тип лесных земель",type_land:"Вид земель",category_land:"Категория земель",yield_class:"Бонитет"};
  function standPopup(q,row) {
    const [uid,label,oid,card]=row,box=document.createElement("div");
    box.append(create("b","Квартал "+q[1]+" · Выдел "+label),create("p",uid));
    for (const key of ["tree_species","timber_stock","age_group","taxation_date"]) if(card[key]!=null) box.append(create("p",fields[key]+": "+card[key]));
    const full=document.createElement("details");full.append(create("summary","Все поля карточки"));
    for(const [k,v] of Object.entries(card))full.append(create("p",(fields[k]||k)+": "+(typeof v==="object"?JSON.stringify(v):v)));
    box.append(full,link("Карточка выдела ФГИС ЛК ↗",official.replace("=CLEARCUT","=TAXATION_PIECE")+encodeURIComponent(oid)));
    const audit=document.createElement("details"), states={unchecked:"Проверка ещё не проводилась",no_record:"В просмотренном архиве нет записи",single_candidate:"Один кандидат по кварталу",multiple_records:"Несколько договорных записей",multiple_candidates:"Несколько возможных арендаторов",identity_incomplete:"ИНН требует проверки",tract_unresolved:"Требуется уточнить урочище"};
    audit.append(create("summary","Сверка с ЛесЕГАИС"),create("p",states[q[4]]||"Проверка ещё не проводилась"));
    for (const [tenant,inn,date] of q[5]||[]) audit.append(create("p",tenant+" · ИНН "+(inn||"не указан")+" · дата в источнике "+String(date||"").slice(0,10)+" UTC"));
    box.append(audit);
    return box;
  }
  let version=0;
  async function drawStands() {
    const revision=++version;
    qgrid.clearLayers();standLayer.clearLayers();
    if(!el("stands").checked) {el("standstatus").textContent="";return;}
    try {
      const all=await quarters();
      if(revision!==version)return;
      const bounds=map.getBounds();
      const visible=all.filter(q=>bounds.intersects([[q[2][1],q[2][0]],[q[2][3],q[2][2]]]));
      for(const q of visible) L.geoJSON(q[3],{interactive:false,style:{weight:.7,color:"#879b86",fill:false}}).addTo(qgrid);
      if(map.getZoom()<12 || visible.length>70){el("standstatus").textContent="Приблизьте карту или выберите квартал, чтобы открыть карточки выделов.";return;}
      el("standstatus").textContent="Загружаются выделы…";
      await Promise.all(visible.map(q=>cache.has(q[0])?null:loadScript("bd_"+q[0].replaceAll(":","_"))));
      if(revision!==version)return;
      let n=0;
      for(const q of visible) for(const row of cache.get(q[0])||[]){
        const layer=L.geoJSON(row[4],{pane:"bedobaStands",style:{color:"#42785c",weight:1,fillColor:"#92b290",fillOpacity:.14}});
        if(!bounds.intersects(layer.getBounds()))continue;
        layer.bindPopup(()=>standPopup(q,row),{maxHeight:280,maxWidth:305});
        layer.addTo(standLayer);n++;
      }
      el("standstatus").textContent="Выделов в окне карты: "+fmt(n)+". Нажмите на выдел, чтобы открыть таксацию.";
    } catch(err){if(revision===version)el("standstatus").textContent=err.message;console.error(err);}
  }
  map.on("moveend",drawStands);el("stands").onchange=drawStands;
  el("quarterform").onsubmit=async e=>{
    e.preventDefault();
    try {
      const q=(await quarters()).find(r=>Number(r[1])===Number(el("qsearch").value));
      if(!q){el("standstatus").textContent="Квартал не найден";return;}
      el("stands").checked=true;
      const box=L.latLngBounds([q[2][1],q[2][0]],[q[2][3],q[2][2]]);
      map.fitBounds(box,{padding:[6,6],maxZoom:14});
      if(map.getZoom()<12)map.setView(box.getCenter(),12);
      drawStands();
    } catch(err){el("standstatus").textContent=err.message;console.error(err);}
  };
  function expand(on) {
    document.querySelector(".mapbox").classList.toggle("expanded",on);
    el("enlarge").setAttribute("aria-pressed",String(on));
    el("enlarge").textContent=on?"Свернуть":"Развернуть";
    requestAnimationFrame(()=>map.invalidateSize());
  }
  el("enlarge").onclick=()=>expand(el("enlarge").getAttribute("aria-pressed")==="false");
  document.addEventListener("keydown",e=>{if(e.key==="Escape")expand(false);});
  L.control.scale({position:"bottomleft",imperial:false}).addTo(map);
  function fullExtent(){map.fitBounds(boundary.getBounds(),{padding:[5,5]});}
  el("fit").onclick=fullExtent;
  function totals(scope,year) {
    const m={};
    for (const k of scope) for (const [col,val] of Object.entries(data.result[k][year])) m[col]=(m[col]||0)+val;
    return m;
  }
  function chooseOwner(k){el("owner").value=k;render();}
  function populateTable(year,selection) {
    el("rows").replaceChildren();
    const sort=[...keys].sort((a,b)=>{
      const rank=k=>k==="unknown"?2:historic.has(k)?1:0;
      return rank(a)-rank(b)||sumVolume(data.result[b][year])-sumVolume(data.result[a][year]);
    });
    for(const k of sort){
      const tr=document.createElement("tr"), name=document.createElement("td");
      const button=document.createElement("button");
      button.append(ownerName(k));
      button.setAttribute("aria-pressed", String(selection===k));
      button.onclick=e=>{e.stopPropagation();chooseOwner(selection===k?"":k);};
      tr.onclick=()=>chooseOwner(selection===k?"":k);
      if(selection===k) tr.className="selected";
      name.append(button,create("small",data.owners[k][1]));tr.append(name);
      for (const y of ["2025","2026"]) tr.append(create("td",textVolume(data.result[k][y])));
      const m=data.result[k][year];
      tr.append(create("td",m.footprint>0?(sumArea(m)>0?ratio(sumArea(m),m.footprint):"н/о"):"н/д"));
      el("rows").append(tr);
    }
  }
  function popup(c,year) {
    const box=document.createElement("div");
    box.append(create("b","Квартал "+c.q+" · "+c.uid.split(":").at(-1)));
    const owner=document.createElement("p");
    owner.append(ownerName(c.owner));
    box.append(owner);
    const basis=c.owner==="unknown"?"Правообладатель требует проверки":c.basis==="registry"?"Поквартальная запись ЛесЕГАИС с ИНН":c.basis==="documents"?"Связь по номерам и датам документов":historic.has(c.owner)?"Исторический контур договора":"Совпадение с перечнем кварталов и выделов";
    box.append(create("p",basis),create("p",c.kind+" · "+c.status));
    if(c.owner==="unknown" && c.candidates.length) box.append(create("p","В архивной записи квартала: "+c.candidates.map(k=>data.owners[k][0]).join(", ")));
    const record=c.years[year], extra=year==="2026"?c.extra:[0,0];
    box.append(create("p",record[0]+extra[0]>0?
      year+" · "+fmt(record[0]+extra[0],2)+" га · "+(record[1]+extra[1]>0?fmt(record[1]+extra[1])+" м³ запаса":"запас неизвестен"):
      year+" · потеря полога по методу не обнаружена"));
    if(extra[0]>0) box.append(create("p","Из них "+fmt(extra[0],2)+" га отнесены к 2026 году по документам."));
    box.append(create("p","Отчёты по датам документов: "+(c.reports.join(", ")||"нет в выборке")));
    box.append(link("Карточка ФГИС ЛК ↗",official+encodeURIComponent(c.oid)));
    return box;
  }
  function populateMap(scope,year,focus) {
    group.clearLayers();
    const cuts=data.cuts.filter(c=>scope.includes(c.owner));
    for(const c of cuts) {
      const current=c.years[year][0]>0;
      const likely=year==="2026" && c.extra[0]>0;
      const color=current?"#225f49":likely?"#a75e1e":"#9ea998";
      const layer=L.geoJSON(c.geometry,{style:{weight:1.2,color,fillColor:color,fillOpacity:(current||likely) ? .85 : .30}});
      layer.bindPopup(()=>popup(c,year));layer.addTo(group);
    }
    if(focus && group.getLayers().length) map.fitBounds(group.getBounds(),{padding:[12,12],maxZoom:12});
    else fullExtent();
    el("mapcount").textContent=fmt(cuts.length)+" лесосек из реестра. Цвет показывает результат расчёта за "+year+" год.";
  }
  function render() {
    const owner=el("owner").value, scope=owner?[owner]:keys, year=el("year").value;
    const a=totals(scope,"2025"), b=totals(scope,"2026"), m=year==="2025"?a:b;
    for(const [suffix,record] of [["25",a],["26",b]]) {
      const n=textVolume(record);
      el("v"+suffix).replaceChildren(document.createTextNode(n+" "),create("small",Number.isFinite(Number(n.replace(",",".")))?"тыс. м³":""));
    }
    el("f25").textContent=fmt(a.area,1)+" га потери полога · "+fmt(a.reports)+" лесосек с отчётом";
    el("f26").textContent=fmt(sumArea(b),1)+" га потери полога · "+fmt(b.reports)+" лесосек с отчётом";
    el("summary").textContent="Из оценки за 2026 год "+fmt(b.volume/1000,1)+" тыс. м³ приходится на изменения между летними съёмками и "+fmt(b.probableVolume/1000,1)+" тыс. м³ на межсезонные изменения с декларацией и отчётом 2026 года. Разный охват периодов ограничивает сравнение годовой динамики.";
    populateTable(year,owner);populateMap(scope,year,Boolean(owner));
    const items=[[fmt(m.footprint,1)+" га","Сплошные лесосеки с датированными документами"],
      [fmt(priceArea(m),1)+" га","Потеря с известным запасом"],
      [ratio(priceArea(m),sumArea(m)),"Доля площади потери с оценкой запаса"],
      [fmt(Math.max(0,b.interval-b.probable),1)+" га","Изменения между сезонами без установленного года"]];
    el("quality").replaceChildren();
    for(const [value,title] of items) {
      const node=document.createElement("div");node.append(create("strong",value),create("span",title));el("quality").append(node);
    }
    const blurb=owner?data.owners[owner][2]:
      data.quarterCount+" кварталов. В реестре "+data.cuts.length+" лесосека, включая "+data.stats["Сплошная рубка"]+" сплошных. По пересечениям с лесосеками проверены "+fmt(data.cardCount)+" карточки выделов.";
    el("evidence").textContent=blurb+" ";
    if(owner) data.owners[owner][3].forEach((url,i)=>el("evidence").append(link("Источник "+(i+1),url)," "));
    const named=totals(scope.filter(k=>!historic.has(k)&&k!=="unknown"),year);
    el("coverage").textContent=owner?"":"По договорам с документами предприятий или судебными решениями 2025 года привязано "+ratio(sumVolume(named),sumVolume(m))+" оценённого запаса за "+year+" год. Остальное приходится на исторические контуры и лесосеки с неизвестным арендатором.";
  }
  el("owner").onchange=render;el("year").onchange=render;
  function download(name,rows) {
    const content=rows.map(row=>row.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF"+content],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  el("export").onclick=()=>{
    const rows=[["Контур","Тип привязки","Год","Запас в периоде, м3","Вероятно по документам, м3","Итого оценка, м3","Потеря в периоде, га","Вероятно по документам, га","С известным запасом, га","Площадь лесосек, га","Лесосек с отчётом","Источники"]];
    for(const k of (el("owner").value?[el("owner").value]:keys)) for(const [year,m] of Object.entries(data.result[k])){
      rows.push([data.owners[k][0],data.owners[k][1],year,m.volume,m.probableVolume,sumVolume(m).toFixed(1),m.area,m.probable,priceArea(m).toFixed(2),m.footprint,m.reports,data.owners[k][3].join(" | ")]);
    }
    download("Бедобинское_оценка_2025_2026.csv",rows);
  };
  el("exportCuts").onclick=()=>{
    const rows=[["Лесосека","Квартал","Контур","Основание","Вид рубки","Статус","Годы отчётов","2025 га","2025 м3","Лето 2026 га","Лето 2026 м3","Вероятно 2026 га","Вероятно 2026 м3","Межсезонная потеря всего, га","Карточка"]];
    for(const c of data.cuts.filter(c=>!el("owner").value||el("owner").value===c.owner)){
      rows.push([c.uid,c.q,data.owners[c.owner][0],c.owner==="unknown"?"Нет":c.basis==="documents"?"Общие документы":c.basis==="registry"?"Запись ЛесЕГАИС":"Перечень кварталов",c.kind,c.status,c.reports.join(", "),...c.years["2025"].slice(0,2),...c.years["2026"].slice(0,2),...c.extra,c.other,official+c.oid]);
    }
    download("Бедобинское_лесосеки_2025_2026.csv",rows);
  };
  const names={base25:"Лето 2025",early26:"Начало лета 2026",late26:"Конец лета 2026"};
  el("dates").textContent=Object.entries(data.periods).map(([k,days])=>names[k]+": "+days.join(", ")).join(". ")+".";
  render();
  function openDistrictMap(){
    if(location.hash!=="#district-map")return;
    expand(true);el("stands").checked=true;drawStands();
  }
  window.addEventListener("hashchange",openDistrictMap);
  openDistrictMap();
})();
