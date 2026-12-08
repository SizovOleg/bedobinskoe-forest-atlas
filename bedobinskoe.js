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
  const isSegezha = key => data.owners[key][1].split(" · ")[0] === "Сегежа";
  function ownerName(key) {
    const name=data.owners[key][0];
    return isSegezha(key) ? create("strong",name) : document.createTextNode(name);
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
  const map=L.map("map",{scrollWheelZoom:true,attributionControl:false,zoomSnap:.25,maxBoundsViscosity:1,bounceAtZoomLimits:false,maxZoom:18});
  const boundary=L.geoJSON(data.boundary,{interactive:false,style:{weight:1.6,color:"#879b86",fillColor:"#dfe8d6",fillOpacity:.65}}).addTo(map);
  const districtBounds=boundary.getBounds(), travelBounds=districtBounds.pad(.04);
  map.setMaxBounds(travelBounds);
  const knownTenure=window.BEDOBA_TENURE.filter(f=>f.properties.owner!=="unknown");
  const mappedQuarter=new Map(knownTenure.map(({properties})=>[properties.uid,properties]));
  const satelliteVisible=()=>el("satellite").checked || el("roscosmos").checked || el("esri").checked;
  function leaseStyle({properties:{owner}}) {
    const image=satelliteVisible(), selection=el("owner").value;
    if(owner==="unknown")return {color:image?"#c8d0c3":"#bac4b8",weight:.65,fillColor:"#eef1e8",fillOpacity:image ? .04 : .27};
    const muted=Boolean(selection && owner!==selection), groupLand=isSegezha(owner), archived=historic.has(owner);
    const color=groupLand?(image?"#79daff":"#185ca7"):archived?(image?"#e1d7ec":"#776e81"):(image?"#ffdb9e":"#916638");
    const fillColor=groupLand?(image?"#36adff":"#57a3ef"):archived?"#b8aebd":"#dfaf70";
    const fillOpacity=image ? (groupLand ? .25 : archived ? .04 : .13) : (groupLand ? .55 : archived ? .13 : .34);
    return {color,fillColor,weight:groupLand?1.6:1,opacity:muted ? .36 : .95,fillOpacity:muted?fillOpacity*.38:fillOpacity,dashArray:archived?"4 3":null};
  }
  function leasePopup(p) {
    const box=document.createElement("div");
    box.append(create("b","Квартал "+p.quarter),create("p","Учётный номер "+p.uid));
    if(p.owner==="unknown"){
      box.append(create("p",p.partial?"Часть квартала без однозначной привязки к арендатору.":"Арендатор по доступным данным однозначно не установлен."),link("Границы кварталов ФГИС ЛК ↗","https://pub.fgislk.gov.ru/map/"));
      return box;
    }
    const company=document.createElement("p");company.append(ownerName(p.owner));box.append(company);
    if(isSegezha(p.owner))box.append(create("p","Группа «Сегежа»"+(p.contract?" · договор "+p.contract:"")));
    box.append(create("p",p.labels?"Часть квартала по перечню выделов":"Контур квартала по перечню аренды"));
    if(p.labels)box.append(create("p","Выделы "+p.labels.join(", ")));
    if(historic.has(p.owner))box.append(create("p","Архивная привязка. Держатель договора на дату рубки требует подтверждения."));
    data.owners[p.owner][3].forEach((url,i)=>box.append(link("Источник "+(i+1),url)," "));
    return box;
  }
  map.createPane("bedobaTenure").style.zIndex="402";
  const leases={};
  for(const key of ["segezha","neighbors","archive","unassigned"]){
    leases[key]=L.geoJSON(null,{pane:"bedobaTenure",style:leaseStyle,
      onEachFeature:(f,layer)=>layer.bindPopup(()=>leasePopup(f.properties),{maxHeight:230})});
  }
  for(const feature of window.BEDOBA_TENURE){
    const owner=feature.properties.owner;
    const key=owner==="unknown"?"unassigned":isSegezha(owner)?"segezha":historic.has(owner)?"archive":"neighbors";
    leases[key].addData(feature);
  }
  const cutRecords=new Map(data.cuts.map(c=>[c.uid,c]));
  const cutLayers={};
  for(const [key,zIndex] of [["other",405],["probable",406],["observed",407]]){
    const pane="cuts-"+key;
    map.createPane(pane).style.zIndex=String(zIndex);
    cutLayers[key]=L.geoJSON(null,{pane,style:cutStyle,onEachFeature:(f,layer)=>{
      layer.bindPopup(()=>popup(cutRecords.get(f.properties.uid),el("year").value),{maxHeight:250});
    }});
  }
  const overlays={...leases,...cutLayers};
  for(const input of document.querySelectorAll("input[data-layer]")){
    const layer=overlays[input.dataset.layer];
    if(input.checked)layer.addTo(map);
    input.onchange=()=>{
      if(input.checked)layer.addTo(map);else layer.remove();
      if(input.dataset.layer in cutLayers)updateCutCount();
    };
  }
  const satellite=L.tileLayer("imagery/{z}/{x}/{y}.webp",{minNativeZoom:7,maxNativeZoom:12,maxZoom:18,
    bounds:[[58.56,96.70],[59.94,98.99]],noWrap:true,updateWhenIdle:true,zIndex:1});
  L.control.attribution({prefix:false}).addTo(map);
  const esri=L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{
    bounds:travelBounds,maxZoom:18,noWrap:true,updateWhenIdle:true,zIndex:3,
    attribution:'<a href="https://www.esri.com/" target="_blank" rel="noopener">Powered by Esri</a> | Esri, Vantor, Earthstar Geographics, and the GIS User Community'
  });
  const roscosmos=L.tileLayer("https://maps.ntsomz.ru/tile_service/tiles/{z}/{x}/{y}.jpeg",{
    bounds:travelBounds,maxZoom:18,noWrap:true,updateWhenIdle:true,zIndex:2
  });
  roscosmos.on("loading",()=>{el("rosstatus").hidden=true;});
  roscosmos.on("tileerror",()=>{if(map.hasLayer(roscosmos))el("rosstatus").hidden=false;});
  esri.on("loading",()=>{el("esristatus").hidden=true;});
  esri.on("tileerror",()=>{if(map.hasLayer(esri))el("esristatus").hidden=false;});
  satellite.on("loading",()=>{el("satstatus").hidden=true;});
  satellite.on("tileerror",()=>{
    if(!el("satellite").checked)return;
    el("satstatus").textContent="Не все спутниковые тайлы загрузились. Для повторной загрузки выключите и включите подложку.";
    el("satstatus").hidden=false;
  });
  function updateImageStyles() {
    const satelliteOn=satelliteVisible();
    boundary.setStyle({color:satelliteOn?"#e9f0e2":"#879b86",fillOpacity:satelliteOn?0:.65});
    Object.values(leases).forEach(layer=>layer.setStyle(leaseStyle));
    Object.values(cutLayers).forEach(group=>group.setStyle(cutStyle));
    drawStands();
  }
  el("satellite").onchange=()=>{
    const on=el("satellite").checked;
    el("satcredit").hidden=!on;el("satstatus").hidden=true;
    if(on)satellite.addTo(map);else satellite.remove();
    updateImageStyles();
  };
  el("esri").onchange=()=>{
    el("esristatus").hidden=true;
    if(el("esri").checked)esri.addTo(map);else esri.remove();
    updateImageStyles();
  };
  el("roscosmos").onchange=()=>{
    const on=el("roscosmos").checked;
    el("roscredit").hidden=!on;el("rosstatus").hidden=true;
    if(on)roscosmos.addTo(map);else roscosmos.remove();
    updateImageStyles();
  };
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
    const lease=mappedQuarter.get(q[0]);
    if(lease && (!lease.labels || lease.labels.includes(Number(label)))) {
      const owner=create("p",historic.has(lease.owner)?"Архивный контур: ":"Аренда по документам: ");
      owner.append(ownerName(lease.owner));box.append(owner);
    }
    for (const key of ["tree_species","timber_stock","age_group","taxation_date"]) if(card[key]!=null) box.append(create("p",fields[key]+": "+card[key]));
    const full=document.createElement("details");full.append(create("summary","Все поля карточки"));
    for(const [k,v] of Object.entries(card))full.append(create("p",(fields[k]||k)+": "+(typeof v==="object"?JSON.stringify(v):v)));
    box.append(full,link("Карточка выдела ФГИС ЛК ↗",official.replace("=CLEARCUT","=TAXATION_PIECE")+encodeURIComponent(oid)));
    box.append(quarterAudit(q));
    return box;
  }
  function quarterAudit(q) {
    const audit=document.createElement("details"), states={unchecked:"Проверка ещё не проводилась",no_record:"В просмотренном архиве нет записи",single_candidate:"Один кандидат по кварталу",multiple_records:"Несколько договорных записей",multiple_candidates:"Несколько возможных арендаторов",identity_incomplete:"ИНН требует проверки",tract_unresolved:"Требуется уточнить урочище"};
    audit.append(create("summary","Сверка с ЛесЕГАИС"),create("p",states[q[4]]||"Проверка ещё не проводилась"));
    for (const [tenant,inn,date] of q[5]||[]) audit.append(create("p",tenant+" · ИНН "+(inn||"не указан")+" · дата в источнике "+String(date||"").slice(0,10)+" UTC"));
    return audit;
  }
  let version=0;
  async function drawStands() {
    const revision=++version;
    qgrid.clearLayers();standLayer.clearLayers();
    if(!el("stands").checked && !el("quarters").checked) {el("standstatus").textContent="";return;}
    try {
      const all=await quarters();
      if(revision!==version)return;
      const bounds=map.getBounds();
      const visible=all.filter(q=>bounds.intersects([[q[2][1],q[2][0]],[q[2][3],q[2][2]]]));
      if(el("quarters").checked)for(const q of visible){
        const outline=L.geoJSON(q[3],{pane:"bedobaStands",style:{weight:1.5,color:satelliteVisible()?"#dce4cb":"#667d67",fill:false}});
        outline.bindPopup(()=>{
          const box=create("div","");
          box.append(create("b","Лесной квартал "+q[1]),create("p","Учётный номер "+q[0]),create("p","Бедобинское участковое лесничество"),quarterAudit(q),link("Источник границы ФГИС ЛК ↗","https://pub.fgislk.gov.ru/map/"));
          return box;
        });outline.addTo(qgrid);
      }
      if(!el("stands").checked){el("standstatus").textContent="Нажмите на границу квартала, чтобы открыть его карточку.";return;}
      if(map.getZoom()<12 || visible.length>70){el("standstatus").textContent="Приблизьте карту или выберите квартал, чтобы открыть карточки выделов.";return;}
      if(visible.some(q=>!cache.has(q[0])))el("standstatus").textContent="Загружаются выделы…";
      await Promise.all(visible.map(q=>cache.has(q[0])?null:loadScript("bd_"+q[0].replaceAll(":","_"))));
      if(revision!==version)return;
      let n=0;
      for(const q of visible) for(const row of cache.get(q[0])||[]){
        const lease=mappedQuarter.get(q[0]);
        const blue=lease && isSegezha(lease.owner) && (!lease.labels || lease.labels.includes(Number(row[1])));
        const image=satelliteVisible();
        const stroke=blue?(image?"#a8e7ff":"#2467aa"):(image?"#e0e7d4":"#687f6e");
        const layer=L.geoJSON(row[4],{pane:"bedobaStands",style:{color:stroke,weight:.85,fillColor:stroke,fillOpacity:image ? .025 : .055}});
        if(!bounds.intersects(layer.getBounds()))continue;
        layer.bindPopup(()=>standPopup(q,row),{maxHeight:280,maxWidth:305});
        layer.addTo(standLayer);n++;
      }
      el("standstatus").textContent="Выделов в окне карты: "+fmt(n)+". Нажмите на выдел, чтобы открыть таксацию.";
    } catch(err){if(revision===version)el("standstatus").textContent=err.message;console.error(err);}
  }
  map.on("moveend",drawStands);el("stands").onchange=drawStands;el("quarters").onchange=drawStands;
  el("quarterform").onsubmit=async e=>{
    e.preventDefault();
    try {
      const q=(await quarters()).find(r=>Number(r[1])===Number(el("qsearch").value));
      if(!q){el("standstatus").textContent="Квартал не найден";return;}
      el("stands").checked=true;
      const box=L.latLngBounds([q[2][1],q[2][0]],[q[2][3],q[2][2]]);
      map.fitBounds(box,{padding:[6,6],maxZoom:14,animate:false});
      if(map.getZoom()<12)map.setView(box.getCenter(),12,{animate:false});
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
  function fullExtent(){map.fitBounds(districtBounds,{padding:[5,5],animate:false});}
  function limitOverview() {
    const size=map.getSize().subtract([10,10]);
    if(size.x<=0 || size.y<=0)return;
    const nw=map.project(districtBounds.getNorthWest(),0), se=map.project(districtBounds.getSouthEast(),0);
    const scale=Math.min(size.x/(se.x-nw.x),size.y/(se.y-nw.y));
    const step=map.options.zoomSnap;
    const minimum=Math.floor(map.getScaleZoom(scale,0)/step)*step;
    const atOverview=map.getZoom()===map.getMinZoom();
    map.setMinZoom(minimum);
    if(atOverview)fullExtent();
  }
  limitOverview();
  map.on("resize",limitOverview);
  new ResizeObserver(()=>map.invalidateSize({pan:false})).observe(el("map"));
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
    box.append(create("b","Лесосека · квартал "+c.q),create("p","Учётный номер "+c.uid));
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
  function cutStyle({properties:p}) {
    const image=satelliteVisible();
    const fillColor=p.current?(image?"#58d29a":"#225f49"):p.likely?(image?"#ffab40":"#a75e1e"):(image?"#edf0e3":"#9ea998");
    const blue=isSegezha(p.owner);
    return {color:blue?(image?"#76d7ff":"#164f97"):fillColor,fillColor,weight:blue?1.6:1.2,fillOpacity:(p.current||p.likely) ? .85 : .32};
  }
  function updateCutCount(){
    const visible=new Set();
    for(const group of Object.values(cutLayers)){
      if(map.hasLayer(group))group.eachLayer(layer=>visible.add(layer.feature.properties.uid));
    }
    el("mapcount").textContent="Включённые слои лесосек за "+el("year").value+" год · "+fmt(visible.size)+" объектов.";
  }
  function populateMap(scope,year,focus) {
    Object.values(cutLayers).forEach(group=>group.clearLayers());
    Object.values(leases).forEach(layer=>layer.setStyle(leaseStyle));
    const extent=L.latLngBounds([]);
    const cuts=data.cuts.filter(c=>scope.includes(c.owner));
    for(const c of cuts) {
      const current=c.years[year][0]>0;
      const likely=year==="2026" && c.extra[0]>0;
      const categories=[];
      if(likely)categories.push("probable");
      if(current)categories.push("observed");
      if(!categories.length)categories.push("other");
      for(const key of categories){
        const feature={type:"Feature",properties:{uid:c.uid,current:key==="observed",likely:key==="probable",owner:c.owner},geometry:c.geometry};
        cutLayers[key].addData(feature);
      }
    }
    if(focus)Object.values(cutLayers).forEach(group=>{if(group.getLayers().length)extent.extend(group.getBounds());});
    if(focus)Object.values(leases).forEach(group=>group.eachLayer(layer=>{
      if(layer.feature.properties.owner!=="unknown" && scope.includes(layer.feature.properties.owner))extent.extend(layer.getBounds());
    }));
    if(focus && extent.isValid())map.fitBounds(extent,{padding:[12,12],maxZoom:12,animate:false});else fullExtent();
    updateCutCount();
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
