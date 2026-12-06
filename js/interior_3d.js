let THREE;

(() => {
  const host = document.getElementById("interior3dViewport");
  if (!host) return;

  let renderer, scene, camera3d, roomGroup, resizeObserver;
  let activeRoomId = null;
  let lastSignature = "";
  const inch = 1 / 12;

  function readJSON(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; }
    catch (_) { return fallback; }
  }
  function box(parent, w, h, d, x, y, z, material, bevel = false) {
    const geometry = new THREE.BoxGeometry(Math.max(.02,w),Math.max(.02,h),Math.max(.02,d));
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function mat(color, roughness=.78, metalness=0) {
    return new THREE.MeshStandardMaterial({color,roughness,metalness});
  }
  let materials;

  function createMaterials() {
    materials = {
    wall:new THREE.MeshStandardMaterial({color:"#e7e4dc",roughness:.82,side:THREE.DoubleSide}), exterior:new THREE.MeshStandardMaterial({color:"#d5d8d1",roughness:.82,side:THREE.DoubleSide}), floor:mat("#b9a98e"),
    wood:mat("#8c6245"), woodLight:mat("#b98d67"), fabric:mat("#aeb9ae"),
    fabricLight:mat("#d0d6cc"), dark:mat("#454b4a"), metal:mat("#747d7b",.35,.65),
    glass:new THREE.MeshPhysicalMaterial({color:"#8fc9dd",roughness:.18,metalness:.05,transparent:true,opacity:.48,side:THREE.DoubleSide}),
    trim:mat("#f5f2e9")
    };
  }

  function addFurniture(group, item) {
    const length=Number(item.lengthIn)||24, depth=Number(item.depthIn)||24;
    const width=length*inch, dep=depth*inch;
    const height=(Number(item.heightIn)||24)*inch;
    const elevation=(Number(item.elevationIn)||0)*inch;
    const x=(Number(item.xIn)||0)*inch+width/2;
    const z=(Number(item.yIn)||0)*inch+dep/2;
    const name=String(item.name||"").toLowerCase();
    const g=new THREE.Group(); g.position.set(x,elevation,z); g.rotation.y=(Number(item.rotation)||0)*Math.PI/180; group.add(g);
    const topY=Math.max(.12,height);
    if (/sofa|loveseat|armchair/.test(name)) {
      const arm=Math.min(.24,width*.12), seatH=Math.min(.42,topY*.48);
      box(g,width,seatH,dep,0,seatH/2,0,materials.fabric);
      box(g,width*.94,Math.max(.12,topY-seatH),dep*.18,0,seatH+(topY-seatH)/2,-dep*.40,materials.fabricLight);
      box(g,arm,topY,dep, -width/2+arm/2,topY/2,0,materials.woodLight);
      box(g,arm,topY,dep, width/2-arm/2,topY/2,0,materials.woodLight);
      const cushionW=(width-2*arm)*.46;
      [-.24,.24].forEach(offset=>box(g,cushionW,.09,dep*.42,offset*(width-2*arm),seatH+.045,dep*.08,materials.fabricLight));
    } else if (/bed/.test(name)) {
      box(g,width,Math.max(.18,height*.45),dep,0,Math.max(.18,height*.45)/2,0,materials.wood);
      box(g,width*.96,.18,dep*.91,0,Math.max(.18,height*.45)+.09,0,materials.trim);
      box(g,width,.12,.12,0,Math.max(.18,height*.45)+.32,-dep/2+.06,materials.woodLight);
      [-.23,.23].forEach(offset=>box(g,width*.35,.13,dep*.22,offset*width,Math.max(.18,height*.45)+.245,-dep*.28,materials.trim));
    } else if (/table|desk|console/.test(name)) {
      const top=.12;
      box(g,width,top,dep,0,Math.max(.25,height)-top/2,0,materials.woodLight);
      const leg=.09, legH=Math.max(.22,height-top);
      [-1,1].forEach(a=>[-1,1].forEach(b=>box(g,leg,legH,leg,a*(width/2-leg/2.2),legH/2,b*(dep/2-leg/2.2),materials.wood)));
    } else if (/chair/.test(name)) {
      box(g,width*.9,.14,dep*.82,0,.48,0,materials.woodLight);
      box(g,width*.9,Math.max(.35,topY-.55),.12,0,.55+Math.max(.35,topY-.55)/2,-dep*.38,materials.wood);
      [-1,1].forEach(a=>[-1,1].forEach(b=>box(g,.07,.48,.07,a*width*.38,.24,b*dep*.34,materials.wood)));
    } else if (/tv|cabinet|wardrobe|bookshelf|refrigerator|vanity|storage|counter|sideboard|rack/.test(name)) {
      box(g,width,topY,dep,0,topY/2,0,/tv unit|sideboard|vanity|counter/.test(name)?materials.wood:materials.woodLight);
      if (/tv unit/.test(name)) {
        box(g,width*.86,Math.max(.04,topY*.055),.025,0,topY*.64,dep/2+.015,materials.dark);
      } else {
        const shelves=Math.max(1,Math.min(4,Math.floor(topY/.55)));
        for(let i=1;i<shelves;i++) box(g,width*.92,.035,dep*.9,0,topY*i/shelves,0,materials.wood);
      }
    } else {
      box(g,width,topY,dep,0,topY/2,0,materials.woodLight);
    }
    return g;
  }

  function makeScene(model, room, slot, items, openings, view) {
    if (roomGroup) { scene.remove(roomGroup); roomGroup.traverse(o=>{if(o.geometry)o.geometry.dispose();}); }
    roomGroup=new THREE.Group(); scene.add(roomGroup);
    const rw=Number(slot.widthIn)*inch, rd=Number(slot.depthIn)*inch;
    const ceilingIn=window.RoomManager?.parseDimensionInches(room.height)||Number(model.ceilingHeightIn)||120;
    const ceiling=ceilingIn*inch;
    const floor=box(roomGroup,rw,.06,rd,rw/2,-.04,rd/2,materials.floor);
    floor.receiveShadow=true;
    // Soft perimeter trim makes the inside faces legible.
    const layout=(model.layout||[]).map(s=>({...s,wallEdits:(window.RoomManager.rooms.find(r=>Number(r.id)===Number(s.id))||{}).wallEdits||{}}));
    const wallModel={...model,openings:{...(model.openings||{}),doors:openings.doors||[],windows:openings.windows||[]}};
    const walls=window.HomeGeometry.generateWallSegments(layout,wallModel)
      .filter(w=>(w.between||[]).map(Number).includes(Number(room.id)));
    walls.forEach(w=>{
      const horizontal=w.orientation==="horizontal";
      const start=horizontal?w.start.xIn-slot.xIn:w.start.yIn-slot.yIn;
      const end=horizontal?w.end.xIn-slot.xIn:w.end.yIn-slot.yIn;
      const coord=horizontal?w.start.yIn-slot.yIn:w.start.xIn-slot.xIn;
      const thick=(Number(w.thicknessIn)||4.5)*inch;
      const len=(end-start)*inch;
      const mesh=box(roomGroup,horizontal?len:thick,ceiling,horizontal?thick:len,
        horizontal?(start+end)*inch/2:coord*inch,ceiling/2,
        horizontal?coord*inch:(start+end)*inch/2,
        w.wallType==="external"?materials.exterior:materials.wall);
      mesh.userData.wallId=w.id;
    });
    // Rebuild the solid header above any partial-height room-to-room opening.
    (model.openings?.openConnections||[]).forEach(opening=>{
      if (!(opening.between||[]).map(Number).includes(Number(room.id)) || opening.fullyOpen || !Number(opening.heightIn)) return;
      const other=Number(opening.between.find(id=>Number(id)!==Number(room.id)));
      const adjacency=window.HomeGeometry.findAdjacencies(layout,wallModel).find(a=>
        [Number(a.roomA),Number(a.roomB)].includes(Number(room.id)) &&
        [Number(a.roomA),Number(a.roomB)].includes(other));
      if(!adjacency || Number(opening.heightIn)>=ceilingIn) return;
      const width=Number(opening.widthIn)||0;
      let start=Number.isFinite(Number(opening.startIn))?Number(opening.startIn):adjacency.startIn;
      if(opening.position==="east-end"||opening.openingAt==="east") start=adjacency.endIn-width;
      const localStart=start-(adjacency.orientation==="horizontal"?slot.xIn:slot.yIn);
      const coord=(adjacency.coordinateIn-(adjacency.orientation==="horizontal"?slot.yIn:slot.xIn))*inch;
      const h=(ceilingIn-Number(opening.heightIn))*inch;
      const thick=(Number((model.specialWalls||[]).find(s=>s.between?.map(Number).includes(Number(room.id))&&s.between.map(Number).includes(other))?.thicknessIn)||model.wallDefaults?.internalThicknessIn||4.5)*inch;
      if(adjacency.orientation==="horizontal") box(roomGroup,width*inch,h,thick,(localStart+width/2)*inch,(Number(opening.heightIn)*inch)+h/2,coord,materials.wall);
      else box(roomGroup,thick,h,width*inch,coord,(Number(opening.heightIn)*inch)+h/2,(localStart+width/2)*inch,materials.wall);
    });
    // Door and window leaves/panes sit in the wall opening, not over the wall.
    [...(openings.doors||[]).map(o=>({...o,kind:"door"})),...(openings.windows||[]).map(o=>({...o,kind:"window"}))]
      .filter(o=>Number(o.roomId)===Number(room.id)).forEach(o=>{
        const off=Number(o.offsetIn)||0, width=(Number(o.widthIn)||0)*inch;
        const h=(Number(o.heightIn)||80)*inch, sill=(Number(o.sillHeightIn)||0)*inch;
        let x,z,w,d;
        if(o.wall==="north"||o.wall==="south"){x=(off+Number(o.widthIn)/2)*inch;z=o.wall==="north"?rd:0;w=width;d=.035;}
        else{x=o.wall==="east"?rw:0;z=(off+Number(o.widthIn)/2)*inch;w=.035;d=width;}
        if(o.kind==="window"){
          box(roomGroup,w,h,d,x,sill+h/2,z,materials.glass);
          const frame=o.wall==="north"||o.wall==="south";
          if(frame){box(roomGroup,w,.045,.08,x,sill,z,materials.trim);box(roomGroup,w,.045,.08,x,sill+h,z,materials.trim);}
          else{box(roomGroup,.08,.045,d,x,sill,z,materials.trim);box(roomGroup,.08,.045,d,x,sill+h,z,materials.trim);}
        } else {
          const leaf=box(roomGroup,w,h,.045,x,h/2,z,materials.woodLight);
          leaf.rotation.y=(o.swing==="outward"?-1:1)*Math.PI/2;
        }
      });
    items.forEach(item=>addFurniture(roomGroup,item));
    // A simple skirting line helps ground the walls.
    return {rw,rd,ceiling};
  }

  function cameraFromView(room, slot, view, dims) {
    const heading=(Number(view.headingDeg)||0)*Math.PI/180;
    const x=(Number(view.xIn)||dims.rw/(2*inch))*inch;
    const z=(Number(view.yIn)||Math.min(24,dims.rd/(3*inch)))*inch;
    const eye=Math.max(24,Math.min(96,Number(view.eyeHeightIn)||60))*inch;
    camera3d.position.set(x,eye,z);
    const lookDistance=Math.max(1.8,Math.min(5,Math.max(dims.rw,dims.rd)*.55));
    camera3d.lookAt(x+Math.sin(heading)*lookDistance,eye-.08,z+Math.cos(heading)*lookDistance);
    camera3d.fov=Math.max(80,Math.min(130,Number(view.fovDeg)||110));
    camera3d.updateProjectionMatrix();
  }

  function renderInterior() {
    const room=window.RoomManager?.rooms?.find(r=>Number(r.id)===Number(activeRoomId));
    const slot=window.HomeModel?.layout?.find(s=>Number(s.id)===Number(activeRoomId));
    if(!room||!slot||!window.HomeGeometry){host.innerHTML='<div class="interior-3d-error">Room geometry is not ready. Refresh this page and try again.</div>';return;}
    const model=window.HomeModel;
    const openings=readJSON("homePlannerOpeningsV1",{doors:[],windows:[]});
    const furniture=readJSON("homePlannerFurnitureV1",{});
    const views=readJSON("homePlannerInteriorViewsV1",{});
    const items=Array.isArray(furniture[String(room.id)])?furniture[String(room.id)]:[];
    const view=views[String(room.id)]||{xIn:slot.widthIn/2,yIn:Math.min(24,slot.depthIn/3),headingDeg:0,eyeHeightIn:60,fovDeg:110};
    const signature=JSON.stringify({id:room.id,slot,items,openings,view,wallDefaults:model.wallDefaults,wallEdits:window.RoomManager.rooms.map(r=>r.wallEdits)});
    if(signature===lastSignature)return;
    lastSignature=signature;
    try {
      const dims=makeScene(model,room,slot,items,openings,view);
      cameraFromView(room,slot,view,dims);
      if (!renderer.getSize(new THREE.Vector2()).x || !renderer.getSize(new THREE.Vector2()).y) {
        renderer.setSize(Math.max(1,host.clientWidth||1200),Math.max(1,host.clientHeight||520),false);
        camera3d.aspect=Math.max(1,host.clientWidth||1200)/Math.max(1,host.clientHeight||520);
        camera3d.updateProjectionMatrix();
      }
      renderer.render(scene,camera3d);
      host.dataset.renderStatus = "rendered";
    } catch (error) {
      console.error("3D interior render failed:",error);
      host.dataset.renderStatus = "error";
      host.innerHTML='<div class="interior-3d-error">The 3D engine loaded, but this room could not be drawn. Check the browser console for the rendering error.</div>';
    }
  }

  async function init() {
    try {
      host.innerHTML='<div class="interior-3d-loading">Loading 3D engine…</div>';
      try {
        THREE = await import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js");
      } catch (primaryError) {
        console.warn("Primary Three.js CDN failed; trying fallback:", primaryError);
        THREE = await import("https://unpkg.com/three@0.170.0/build/three.module.js");
      }
      createMaterials();
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
      renderer.shadowMap.enabled=true;
      renderer.shadowMap.type=THREE.PCFSoftShadowMap;
      renderer.outputColorSpace=THREE.SRGBColorSpace;
      renderer.toneMapping=THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.05;
      host.innerHTML="";
      host.appendChild(renderer.domElement);
      // Set a non-zero drawing buffer immediately; ResizeObserver may fire
      // before room data is ready, so the first render must not depend on it.
      const initialWidth=Math.max(1,host.clientWidth||1200);
      const initialHeight=Math.max(1,host.clientHeight||520);
      renderer.setSize(initialWidth,initialHeight,false);
      scene=new THREE.Scene();
      scene.background=new THREE.Color("#e5edf0");
      scene.fog=new THREE.Fog("#e5edf0",18,42);
      camera3d=new THREE.PerspectiveCamera(110,1,.05,100);
      scene.add(new THREE.HemisphereLight("#ffffff","#b6ad9b",2.1));
      const sun=new THREE.DirectionalLight("#fff4df",2.5);
      sun.position.set(-5,10,7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
      scene.add(sun);
      const fill=new THREE.DirectionalLight("#dceaff",.7);fill.position.set(6,5,-4);scene.add(fill);
      const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),mat("#d8ddd8"));
      ground.rotation.x=-Math.PI/2;ground.position.y=-.11;ground.receiveShadow=true;scene.add(ground);
      resizeObserver=new ResizeObserver(()=>{
        const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
        renderer.setSize(w,h,false);camera3d.aspect=w/h;camera3d.updateProjectionMatrix();
        if(activeRoomId!==null)renderInterior();
      });
      resizeObserver.observe(host);
      window.addEventListener("homePlannerInteriorUpdate",renderInterior);
      window.addEventListener("homePlannerRoomLoaded",event=>{activeRoomId=event.detail.roomId;lastSignature="";renderInterior();});
      window.addEventListener("resize",()=>{if(activeRoomId!==null)renderInterior();});
      if(window.RoomManager?.rooms?.length){
        activeRoomId=Number(new URLSearchParams(location.search).get("roomId"))||window.RoomManager.rooms[0].id;
        lastSignature="";
        renderInterior();
      } else {
        host.innerHTML='<div class="interior-3d-loading">Waiting for room data…</div>';
      }
    } catch(error) {
      console.error("3D interior initialisation failed:",error);
      host.innerHTML='<div class="interior-3d-error">The 3D view could not load. Check your internet connection or whether this browser allows WebGL, then refresh. Details are available in the browser console.</div>';
    }
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();