document.addEventListener("DOMContentLoaded", async () => {
  const $ = id => document.getElementById(id);
  const roomSelect = $("furnitureRoomSelect");
  const canvas = $("furnitureCanvas");
  const status = $("furnitureStatus");
  const storageKey = "homePlannerFurnitureV1";
  const templates = {
    "Living Room": [
      ["Sofa",84,36,34],["Loveseat",66,36,34],["Armchair",32,32,34],
      ["TV unit",60,16,24],["Coffee table",36,24,16],["Side table",20,20,20],
      ["Bookshelf",30,12,72],["Dining table",48,36,30],["Dining chair",18,20,36]
    ],
    "Bedroom": [
      ["King bed",80,76,24],["Queen bed",60,80,24],["Single bed",36,75,24],
      ["Wardrobe",48,24,84],["Bedside table",20,18,22],["Dresser",40,20,34],
      ["Study desk",48,24,30],["Chair",20,20,36]
    ],
    "Kitchen": [
      ["Kitchen counter",72,24,36],["Base cabinet",30,24,36],["Wall cabinet",30,12,30],
      ["Refrigerator",30,30,70],["Dining table",48,36,30],["Dining chair",18,20,36]
    ],
    "Washroom": [
      ["Washbasin vanity",30,20,34],["Toilet",28,28,30],["Shower area",36,36,84],
      ["Storage cabinet",18,16,72]
    ],
    "Passage": [["Shoe rack",30,12,30],["Console table",36,14,30],["Wall cabinet",24,12,24]],
    "Balcony": [["Outdoor chair",24,24,32],["Small table",24,24,28],["Planter",18,18,18]],
    "Dining Room": [["Dining table",60,36,30],["Dining chair",18,20,36],["Sideboard",48,18,34]],
    "Other": [["Cabinet",30,18,36],["Table",36,24,30],["Chair",20,20,36]]
  };
  let rooms = [];
  let room = null;
  let roomWidth = 0;
  let roomDepth = 0;
  let furnitureByRoom = {};
  let roomOpenings = { doors: [], windows: [] };
  let selectedId = null;
  let dragState = null;
  const interiorViewsKey = "homePlannerInteriorViewsV1";
  let interiorViews = {};
  let camera = null;
  try {
    const savedViews = localStorage.getItem(interiorViewsKey);
    if (savedViews) interiorViews = JSON.parse(savedViews) || {};
  } catch (error) { console.warn("Unable to load interior viewpoints:", error); }

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) furnitureByRoom = JSON.parse(saved) || {};
  } catch (error) {
    console.warn("Unable to load furniture:", error);
    furnitureByRoom = {};
  }

  try {
    const savedOpenings = localStorage.getItem("homePlannerOpeningsV1");
    if (savedOpenings) {
      const parsed = JSON.parse(savedOpenings);
      roomOpenings = { doors: Array.isArray(parsed.doors) ? parsed.doors : [], windows: Array.isArray(parsed.windows) ? parsed.windows : [] };
    }
  } catch (error) { console.warn('Unable to load opening clearances:', error); }

  await RoomManager.initialize();
  rooms = RoomManager.rooms || [];
  if (!rooms.length) {
    canvas.textContent = "Add a room in the home planner before placing furniture.";
    return;
  }
  roomSelect.innerHTML = rooms.map(item =>
    '<option value="' + item.id + '">' + escapeHtml(item.name) + '</option>'
  ).join("");
  const requestedId = Number(new URLSearchParams(window.location.search).get("roomId"));
  roomSelect.value = String(rooms.some(item => item.id === requestedId) ? requestedId : rooms[0].id);
  roomSelect.addEventListener("change", () => {
    window.location.href = "furniture.html?roomId=" + encodeURIComponent(roomSelect.value);
  });

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
    })[char]);
  }
  function currentItems() {
    const key = String(room.id);
    if (!Array.isArray(furnitureByRoom[key])) furnitureByRoom[key] = [];
    return furnitureByRoom[key];
  }
  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(furnitureByRoom));
      status.textContent = "Furniture layout saved in this browser.";
      window.dispatchEvent(new Event("homePlannerInteriorUpdate"));
      return true;
    } catch (error) {
      status.textContent = "Could not save furniture layout in this browser.";
      return false;
    }
  }
  function dimensions(item) {
    const rotated = (item.rotation || 0) % 180 !== 0;
    return {
      width: rotated ? Number(item.depthIn) : Number(item.lengthIn),
      depth: rotated ? Number(item.lengthIn) : Number(item.depthIn)
    };
  }
  function openingClearanceZones() {
    const zones = [];
    [...roomOpenings.doors.map(item => ({...item,kind:'door'})), ...roomOpenings.windows.map(item => ({...item,kind:'window'}))]
      .filter(item => Number(item.roomId) === Number(room.id))
      .forEach(item => {
        const offset = Number(item.offsetIn), width = Number(item.widthIn);
        if (!Number.isFinite(offset) || !Number.isFinite(width) || width <= 0) return;
        const depth = item.kind === 'door'
          ? ((item.swing || 'inward') === 'outward' ? 12 : Math.max(24,width))
          : (Number.isFinite(Number(item.clearanceIn)) ? Math.max(0,Number(item.clearanceIn)) : 12);
        let zone;
        if (item.wall === 'south') zone = {x:offset,y:0,width,depth};
        else if (item.wall === 'north') zone = {x:offset,y:roomDepth-depth,width,depth};
        else if (item.wall === 'west') zone = {x:0,y:offset,width:depth,depth:width};
        else if (item.wall === 'east') zone = {x:roomWidth-depth,y:offset,width:depth,depth:width};
        if (!zone) return;
        zone.x = Math.max(0,zone.x); zone.y = Math.max(0,zone.y);
        zone.width = Math.min(zone.width,roomWidth-zone.x); zone.depth = Math.min(zone.depth,roomDepth-zone.y);
        zone.kind = item.kind; zone.label = item.kind === 'door' ? 'Door clearance' : 'Window access';
        if (zone.width > 0 && zone.depth > 0) zones.push(zone);
      });
    return zones;
  }
  function overlaps(a,b) {
    return a.x < b.x+b.width-0.01 && a.x+a.width > b.x+0.01 && a.y < b.y+b.depth-0.01 && a.y+a.depth > b.y+0.01;
  }
  function validPlacement(candidate, ignoreId = null) {
    const size = dimensions(candidate);
    const x = Number(candidate.xIn), y = Number(candidate.yIn);
    if (![x,y,size.width,size.depth].every(Number.isFinite) || x < 0 || y < 0 || x+size.width > roomWidth+0.001 || y+size.depth > roomDepth+0.001) return false;
    const footprint = {x,y,width:size.width,depth:size.depth};
    if (openingClearanceZones().some(zone => overlaps(footprint,zone))) return false;
    return !currentItems().some(item => {
      if (item.id === ignoreId) return false;
      const other = dimensions(item);
      return overlaps(footprint,{x:Number(item.xIn),y:Number(item.yIn),width:other.width,depth:other.depth});
    });
  }
  function syncSelectedControls() {
    const item = currentItems().find(entry => entry.id === selectedId);
    $("selectedFurnitureName").textContent = item ? item.name : "No item selected";
    $("selectedLength").disabled = !item;
    $("selectedWidth").disabled = !item;
    $("selectedHeight").disabled = !item;
    $("selectedElevation").disabled = !item;
    $("updateFurniture").disabled = !item;
    $("rotateFurniture").disabled = !item;
    $("deleteFurniture").disabled = !item;
    if (item) {
      $("selectedLength").value = item.lengthIn;
      $("selectedWidth").value = item.depthIn;
      $("selectedHeight").value = item.heightIn ?? "";
      $("selectedElevation").value = item.elevationIn ?? 0;
    } else {
      $("selectedLength").value = "";
      $("selectedWidth").value = "";
      $("selectedHeight").value = "";
      $("selectedElevation").value = "";
    }
  }
  function setSelected(id) {
    selectedId = id;
    syncSelectedControls();
    render();
  }
  function renderLibrary() {
    const list = templates[room.type] || templates.Other;
    $("furnitureType").innerHTML = list.map((entry,index) =>
      '<option value="' + index + '">' + escapeHtml(entry[0]) + '</option>'
    ).join("");
    const applyTemplate = () => {
      const entry = list[Number($("furnitureType").value)] || list[0];
      $("furnitureLength").value = entry[1];
      $("furnitureWidth").value = entry[2];
      $("furnitureHeight").value = entry[3];
    };
    $("furnitureType").onchange = applyTemplate;
    applyTemplate();
  }
  function render() {
    if (!room) return;
    const pad = 24, viewWidth = roomWidth + pad * 2, viewHeight = roomDepth + pad * 2;
    const grid = [];
    for (let x=0; x<=roomWidth; x+=12) {
      grid.push('<line class="furniture-grid-line" x1="' + (pad+x) + '" y1="' + pad + '" x2="' + (pad+x) + '" y2="' + (pad+roomDepth) + '"/>');
    }
    for (let y=0; y<=roomDepth; y+=12) {
      const sy = pad + roomDepth - y;
      grid.push('<line class="furniture-grid-line" x1="' + pad + '" y1="' + sy + '" x2="' + (pad+roomWidth) + '" y2="' + sy + '"/>');
    }
    const clearanceShapes = openingClearanceZones().map(zone => {
      const x = pad + zone.x, y = pad + roomDepth - zone.y - zone.depth;
      return '<g class="furniture-clearance ' + zone.kind + '"><rect x="' + x + '" y="' + y + '" width="' + zone.width + '" height="' + zone.depth + '"/><text x="' + (x+zone.width/2) + '" y="' + (y+zone.depth/2) + '" text-anchor="middle" dominant-baseline="middle">' + escapeHtml(zone.label) + '</text></g>';
    }).join('');
    const shapes = currentItems().map(item => {
      const size = dimensions(item);
      const x = pad + item.xIn;
      const y = pad + roomDepth - item.yIn - size.depth;
      const selected = item.id === selectedId;
      return '<g class="furniture-item' + (selected ? ' selected' : '') + '" data-furniture-id="' + item.id + '">' +
        '<rect x="' + x + '" y="' + y + '" width="' + size.width + '" height="' + size.depth + '" rx="2"/>' +
        '<text x="' + (x+size.width/2) + '" y="' + (y+size.depth/2) + '" text-anchor="middle" dominant-baseline="middle">' + escapeHtml(item.name) + '</text>' +
        '<text class="furniture-size-label" x="' + (x+size.width/2) + '" y="' + (y+size.depth/2+10) + '" text-anchor="middle">' + size.width + ' × ' + size.depth + '</text></g>';
    }).join("");
    canvas.innerHTML = '<svg class="furniture-svg" viewBox="0 0 ' + viewWidth + ' ' + viewHeight + '" preserveAspectRatio="none" role="img" aria-label="' + escapeHtml(room.name) + ' furniture plan">' +
      '<text class="furniture-north" x="' + (pad+roomWidth-3) + '" y="14" text-anchor="end">N ↑</text>' +
      '<rect class="furniture-room-outline" x="' + pad + '" y="' + pad + '" width="' + roomWidth + '" height="' + roomDepth + '"/>' +
      grid.join("") +
      clearanceShapes +
      shapes +
      (camera ? '<g class="furniture-camera-marker"><circle cx="' + (pad+camera.xIn) + '" cy="' + (pad+roomDepth-camera.yIn) + '" r="5"/><line x1="' + (pad+camera.xIn) + '" y1="' + (pad+roomDepth-camera.yIn) + '" x2="' + (pad+camera.xIn+14*Math.sin((camera.headingDeg||0)*Math.PI/180)) + '" y2="' + (pad+roomDepth-camera.yIn-14*Math.cos((camera.headingDeg||0)*Math.PI/180)) + '"/></g>' : '') +
      '<text class="furniture-dimension-label" x="' + (pad+roomWidth/2) + '" y="' + (pad+roomDepth+17) + '" text-anchor="middle">' + roomWidth + ' in</text>' +
      '<text class="furniture-dimension-label" x="8" y="' + (pad+roomDepth/2) + '" text-anchor="middle" transform="rotate(-90 8 ' + (pad+roomDepth/2) + ')">' + roomDepth + ' in</text>' +
      '</svg>';
    const items = currentItems();
    $("furnitureList").innerHTML = items.length ? items.map(item =>
      '<button type="button" class="furniture-list-item' + (item.id === selectedId ? ' active' : '') + '" data-select-furniture="' + item.id + '">' +
      '<span>' + escapeHtml(item.name) + '</span><small>' + item.lengthIn + ' × ' + item.depthIn + ' in</small></button>'
    ).join("") : '<p class="muted-label">No furniture added yet.</p>';
    canvas.querySelectorAll("[data-furniture-id]").forEach(group => {
      group.addEventListener("pointerdown", event => {
        const item = currentItems().find(entry => entry.id === group.dataset.furnitureId);
        if (!item) return;
        event.preventDefault();
        selectedId = item.id;
        syncSelectedControls();
        canvas.querySelectorAll(".furniture-item").forEach(node =>
          node.classList.toggle("selected", node.dataset.furnitureId === item.id)
        );
        $("furnitureList").querySelectorAll("[data-select-furniture]").forEach(node =>
          node.classList.toggle("active", node.dataset.selectFurniture === item.id)
        );
        const rect = canvas.querySelector("svg").getBoundingClientRect();
        dragState = {
          id: item.id, startX: event.clientX, startY: event.clientY,
          rect, baseX: item.xIn, baseY: item.yIn, group
        };
        group.classList.add("dragging");
        group.setPointerCapture?.(event.pointerId);
      });
    });
    $("furnitureList").querySelectorAll("[data-select-furniture]").forEach(button => {
      button.addEventListener("click", () => setSelected(button.dataset.selectFurniture));
    });
    drawInteriorView();
  }

  function cameraForRoom() {
    const saved = interiorViews[String(room.id)];
    if (saved && Number.isFinite(Number(saved.xIn)) && Number.isFinite(Number(saved.yIn))) {
      const legacyHeadings = { north:0, east:90, south:180, west:270 };
      const rawHeading = Number.isFinite(Number(saved.headingDeg)) ? Number(saved.headingDeg) : (legacyHeadings[saved.direction] ?? 0);
      const headingDeg = (Math.round((((rawHeading % 360) + 360) % 360) / 15) * 15) % 360;
      return { xIn:Number(saved.xIn), yIn:Number(saved.yIn), headingDeg, eyeHeightIn:Number(saved.eyeHeightIn) || 60, fovDeg:Number(saved.fovDeg) || 110 };
    }
    return { xIn:roomWidth/2, yIn:Math.min(24,roomDepth/3), headingDeg:0, eyeHeightIn:60, fovDeg:110 };
  }
  function saveCamera() {
    if (!room || !camera) return;
    interiorViews[String(room.id)] = {...camera};
    try { localStorage.setItem(interiorViewsKey,JSON.stringify(interiorViews)); } catch (error) {
      $("interiorViewStatus").textContent = "Could not save this camera position.";
    }
    updateCameraControls();
    window.dispatchEvent(new Event("homePlannerInteriorUpdate"));
  }
  function updateCameraControls() {
    if (!camera) return;
    const heading = (Math.round((((Number(camera.headingDeg) % 360) + 360) % 360) / 15) * 15) % 360;
    camera.headingDeg = heading;
    const cardinal = heading === 0 ? "North" : heading === 90 ? "East" : heading === 180 ? "South" : heading === 270 ? "West" : "";
    $("interiorHeading").value = Math.round(heading);
    $("interiorHeadingValue").textContent = Math.round(heading) + "°" + (cardinal ? " · " + cardinal : "");
    $("interiorEyeHeight").value = camera.eyeHeightIn;
    $("interiorFov").value = camera.fovDeg;
    $("interiorFovValue").textContent = camera.fovDeg + "°";
    $("interiorCameraPosition").textContent = "Camera position: " + camera.xIn.toFixed(1) + "″ east, " + camera.yIn.toFixed(1) + "″ north from room's southwest corner";
  }
  function drawInteriorView() {
    const canvas = $("interiorPerspectiveCanvas");
    if (!canvas || !room) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (!camera) camera = cameraForRoom();
    const W=canvas.width,H=canvas.height;
    ctx.clearRect(0,0,W,H);
    const sky=ctx.createLinearGradient(0,0,0,H);
    sky.addColorStop(0,"#e8eef0"); sky.addColorStop(.62,"#f5f4ee"); sky.addColorStop(1,"#d8d5ca");
    ctx.fillStyle=sky; ctx.fillRect(0,0,W,H);
    const heading=(Number(camera.headingDeg)||0)*Math.PI/180;
    // Heading is clockwise from north: 0° north, 90° east.
    const forward={x:Math.sin(heading),y:Math.cos(heading)};
    const right={x:forward.y,y:-forward.x};
    const eye=Math.max(24,Math.min(96,Number(camera.eyeHeightIn)||60));
    const roomSlot=(HomeModel.layout||[]).find(slot=>Number(slot.id)===Number(room.id));
    if (!roomSlot) return;
    const layout=(HomeModel.layout||[]).map(slot=>({
      ...slot,
      wallEdits:(rooms.find(entry=>Number(entry.id)===Number(slot.id))||{}).wallEdits||{}
    }));
    const wallModel={
      ...HomeModel,
      openings:{
        ...(HomeModel.openings||{}),
        doors:roomOpenings.doors,
        windows:roomOpenings.windows
      }
    };
    const wallSegments=window.HomeGeometry
      ? HomeGeometry.generateWallSegments(layout,wallModel).filter(wall=>(wall.between||[]).map(Number).includes(Number(room.id)))
      : [];
    const fov=Math.max(80,Math.min(130,Number(camera.fovDeg)||110))*Math.PI/180;
    const focal=(W/2)/Math.tan(fov/2);
    const project=(x,y,z)=>{
      const dx=x-camera.xIn,dy=y-camera.yIn;
      const depth=dx*forward.x+dy*forward.y;
      const lateral=dx*right.x+dy*right.y;
      if (depth<=1) return null;
      return {x:W/2+focal*lateral/depth,y:H*.49-focal*(z-eye)/depth,depth};
    };
    const worldAt=(depth,lateral)=>({
      x:camera.xIn+forward.x*depth+right.x*lateral,
      y:camera.yIn+forward.y*depth+right.y*lateral
    });
    const polygon=(points,fill,stroke="#777",lineWidth=1)=>{
      if (points.some(p=>!p)) return;
      ctx.beginPath(); ctx.moveTo(points[0].x,points[0].y);
      points.slice(1).forEach(p=>ctx.lineTo(p.x,p.y)); ctx.closePath();
      ctx.fillStyle=fill; ctx.fill();
      if (stroke) { ctx.strokeStyle=stroke; ctx.lineWidth=lineWidth; ctx.stroke(); }
    };
    const ceiling=RoomManager.parseDimensionInches(room.height)||Number(HomeModel.ceilingHeightIn)||120;
    const clipNear = points => {
      const output=[];
      points.forEach((point,index)=>{
        const next=points[(index+1)%points.length];
        const da=(point.x-camera.xIn)*forward.x+(point.y-camera.yIn)*forward.y;
        const db=(next.x-camera.xIn)*forward.x+(next.y-camera.yIn)*forward.y;
        const insideA=da>1, insideB=db>1;
        if(insideA) output.push(point);
        if(insideA!==insideB){
          const t=(1-da)/(db-da);
          output.push({x:point.x+(next.x-point.x)*t,y:point.y+(next.y-point.y)*t});
        }
      });
      return output;
    };
    const roomCorners=clipNear([
      {x:roomSlot.xIn,y:roomSlot.yIn},
      {x:roomSlot.xIn+roomSlot.widthIn,y:roomSlot.yIn},
      {x:roomSlot.xIn+roomSlot.widthIn,y:roomSlot.yIn+roomSlot.depthIn},
      {x:roomSlot.xIn,y:roomSlot.yIn+roomSlot.depthIn}
    ]);
    polygon(roomCorners.map(point=>project(point.x,point.y,0)),"#c9c3b5","#8e8a80",2);

    const drawWallPrism=(orientation,coordinate,start,end,thickness,bottom,top,wallType)=>{
      if(end-start<=0.01||top-bottom<=0.01) return;
      const half=thickness/2;
      const cameraSide=orientation==="horizontal"
        ? (camera.yIn<=coordinate?-1:1)
        : (camera.xIn<=coordinate?-1:1);
      let nearA,nearB,farA,farB;
      if(orientation==="horizontal"){
        nearA={x:start,y:coordinate+cameraSide*half};
        nearB={x:end,y:coordinate+cameraSide*half};
        farA={x:start,y:coordinate-cameraSide*half};
        farB={x:end,y:coordinate-cameraSide*half};
      }else{
        nearA={x:coordinate+cameraSide*half,y:start};
        nearB={x:coordinate+cameraSide*half,y:end};
        farA={x:coordinate-cameraSide*half,y:start};
        farB={x:coordinate-cameraSide*half,y:end};
      }
      const shade=wallType==="external"?"#aeb8ad":"#c2cbc1";
      polygon([project(nearA.x,nearA.y,bottom),project(nearB.x,nearB.y,bottom),project(nearB.x,nearB.y,top),project(nearA.x,nearA.y,top)],shade,"#778579",1.2);
      polygon([project(nearA.x,nearA.y,top),project(nearB.x,nearB.y,top),project(farB.x,farB.y,top),project(farA.x,farA.y,top)],"#dce2d8","#778579",1);
    };
    const wallHeight=wall=>Math.max(...(wall.between||[]).map(id=>{
      const adjacent=rooms.find(entry=>Number(entry.id)===Number(id));
      return RoomManager.parseDimensionInches(adjacent&&adjacent.height)||ceiling;
    }));
    wallSegments.sort((a,b)=>{
      const ax=(a.start.xIn+a.end.xIn)/2, ay=(a.start.yIn+a.end.yIn)/2;
      const bx=(b.start.xIn+b.end.xIn)/2, by=(b.start.yIn+b.end.yIn)/2;
      return ((bx-camera.xIn)*forward.x+(by-camera.yIn)*forward.y)-((ax-camera.xIn)*forward.x+(ay-camera.yIn)*forward.y);
    }).forEach(wall=>{
      const horizontal=wall.orientation==="horizontal";
      drawWallPrism(wall.orientation,horizontal?wall.start.yIn:wall.start.xIn,
        horizontal?wall.start.xIn:wall.start.yIn,
        horizontal?wall.end.xIn:wall.end.yIn,
        Number(wall.thicknessIn)||4.5,0,wallHeight(wall),wall.wallType);
    });

    (HomeModel.openings&&HomeModel.openings.openConnections||[]).forEach(opening=>{
      if(!(opening.between||[]).map(Number).includes(Number(room.id))||opening.fullyOpen) return;
      const otherId=opening.between.map(Number).find(id=>id!==Number(room.id));
      const adjacency=HomeGeometry.findAdjacencies(layout,wallModel).find(item=>
        [Number(item.roomA),Number(item.roomB)].includes(Number(room.id)) &&
        [Number(item.roomA),Number(item.roomB)].includes(otherId));
      if(!adjacency||!Number(opening.heightIn)||opening.heightIn>=ceiling) return;
      const width=Number(opening.widthIn)||0;
      let start=Number.isFinite(Number(opening.startIn))?Number(opening.startIn):adjacency.startIn;
      if(opening.position==="east-end"||opening.openingAt==="east") start=adjacency.endIn-width;
      else if(opening.position==="west-end"||opening.openingAt==="west") start=adjacency.startIn;
      const pair=(HomeModel.specialWalls||[]).find(item=>item.between&&item.between.map(Number).includes(Number(room.id))&&item.between.map(Number).includes(otherId));
      const thickness=Number(pair&&pair.thicknessIn)||Number(HomeModel.wallDefaults&&HomeModel.wallDefaults.internalThicknessIn)||4.5;
      drawWallPrism(adjacency.orientation,adjacency.coordinateIn,start,start+width,thickness,Number(opening.heightIn),ceiling,"internal");
    });
    // Draw the room's registered doors/windows as wall-mounted panels in the perspective.
    [...roomOpenings.doors.map(o=>({...o,kind:"door"})),...roomOpenings.windows.map(o=>({...o,kind:"window"}))]
      .filter(o=>Number(o.roomId)===Number(room.id)).forEach(o=>{
        const off=Number(o.offsetIn)||0, width=Number(o.widthIn)||0;
        let pts;
        if (o.wall==="north") pts=[{x:off,y:roomDepth},{x:off+width,y:roomDepth}];
        else if (o.wall==="south") pts=[{x:off,y:0},{x:off+width,y:0}];
        else if (o.wall==="east") pts=[{x:roomWidth,y:off},{x:roomWidth,y:off+width}];
        else if (o.wall==="west") pts=[{x:0,y:off},{x:0,y:off+width}];
        if (!pts) return;
        const bottom=o.kind==="window"?(Number(o.sillHeightIn)||0):0;
        const top=bottom+(Number(o.heightIn)||0);
        const projectedPts=[project(pts[0].x,pts[0].y,bottom),project(pts[1].x,pts[1].y,bottom),project(pts[1].x,pts[1].y,top),project(pts[0].x,pts[0].y,top)];
        if (projectedPts.some(p=>!p)) return;
        polygon(projectedPts,o.kind==="window"?"rgba(88,174,211,.58)":"rgba(156,111,75,.9)",o.kind==="window"?"#347c9d":"#704b31",2);
      });
    // Render furniture as perspective boxes; elevation raises the bottom of each item.
    const furnitureBoxes=currentItems().map(item=>{
      const size=dimensions(item),x=Number(item.xIn),y=Number(item.yIn);
      const z0=Math.max(0,Number(item.elevationIn)||0);
      const h=Math.max(1,Number(item.heightIn)||24);
      const x0=x,x1=x+size.width,y0=y,y1=y+size.depth,z1=z0+h;
      const corners=[
        [x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],
        [x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]
      ];
      const depths=corners.map(p=>{
        const dx=p[0]-camera.xIn,dy=p[1]-camera.yIn;
        return dx*forward.x+dy*forward.y;
      });
      return {item,corners,depth:depths.reduce((a,b)=>a+b,0)/depths.length};
    }).filter(box=>box.depth>1).sort((a,b)=>b.depth-a.depth);
    furnitureBoxes.forEach(box=>{
      const p=box.corners.map(c=>project(c[0],c[1],c[2]));
      if (p.some(v=>!v)) return;
      polygon([p[0],p[1],p[5],p[4]],"#b9a58f","#6f6559",1.5);
      polygon([p[1],p[2],p[6],p[5]],"#9d8b78","#6f6559",1.5);
      polygon([p[4],p[5],p[6],p[7]],"#d8c8b4","#6f6559",1.5);
      const center=project((box.corners[0][0]+box.corners[6][0])/2,(box.corners[0][1]+box.corners[6][1])/2,(box.corners[0][2]+box.corners[6][2])/2);
      if (center && center.y>0 && center.y<H) {
        ctx.fillStyle="#3e403b"; ctx.font="12px sans-serif"; ctx.textAlign="center";
        ctx.fillText(box.item.name,center.x,center.y);
      }
    });
    // Subtle horizon and viewpoint caption.
    ctx.fillStyle="rgba(255,255,255,.72)"; ctx.fillRect(14,H-34,260,22);
    ctx.fillStyle="#48534a"; ctx.font="12px sans-serif"; ctx.textAlign="left";
    ctx.fillText("View heading "+Math.round(camera.headingDeg)+"° · eye height "+eye+"″",24,H-19);
  }

  function loadRoom() {
    room = rooms.find(item => String(item.id) === roomSelect.value);
    if (!room) return;
    const slot = HomeModel.layout.find(item => item.id === room.id);
    roomWidth = Number(slot?.widthIn ?? room.widthIn ?? RoomManager.parseDimensionInches(room.length));
    roomDepth = Number(slot?.depthIn ?? room.depthIn ?? RoomManager.parseDimensionInches(room.width));
    $("furnitureRoomTitle").textContent = room.name;
    $("furnitureRoomDimensions").textContent = roomWidth + ' in × ' + roomDepth + ' in';
    renderLibrary();
    camera = cameraForRoom();
    updateCameraControls();
    setSelected(null);
    status.textContent = "";
    window.dispatchEvent(new CustomEvent("homePlannerRoomLoaded",{detail:{roomId:Number(room.id)}}));
  }

  $("interiorHeading").addEventListener("input", () => {
    if (!camera) return;
    camera.headingDeg = Number($("interiorHeading").value);
    updateCameraControls();
    saveCamera(); drawInteriorView(); render();
  });
  $("interiorEyeHeight").addEventListener("change", () => {
    if (!camera) return;
    const value=Number($("interiorEyeHeight").value);
    if (!Number.isFinite(value) || value<24 || value>96) {
      $("interiorViewStatus").textContent="Camera height must be between 24 and 96 inches.";
      $("interiorEyeHeight").value=camera.eyeHeightIn;
      return;
    }
    camera.eyeHeightIn=value; saveCamera(); drawInteriorView();
  });
  $("interiorFov").addEventListener("input", () => {
    if (!camera) return;
    camera.fovDeg=Number($("interiorFov").value);
    $("interiorFovValue").textContent=camera.fovDeg+"°";
    saveCamera(); drawInteriorView();
  });
  canvas.addEventListener("click", event => {
    if (event.target.closest(".furniture-item")) return;
    const svg=canvas.querySelector("svg");
    if (!svg || !room) return;
    const rect=svg.getBoundingClientRect();
    const viewWidth=roomWidth+48, viewHeight=roomDepth+48;
    const px=(event.clientX-rect.left)*viewWidth/rect.width;
    const py=(event.clientY-rect.top)*viewHeight/rect.height;
    const x=Math.max(6,Math.min(roomWidth-6,px-24));
    const y=Math.max(6,Math.min(roomDepth-6,roomDepth-(py-24)));
    camera.xIn=x; camera.yIn=y;
    $("interiorViewStatus").textContent="Camera position updated.";
    saveCamera(); drawInteriorView(); render();
  });

  $("addFurniture").addEventListener("click", () => {
    const name = $("furnitureType").selectedOptions[0]?.textContent || "Furniture";
    const length = Number($("furnitureLength").value);
    const depth = Number($("furnitureWidth").value);
    const height = $("furnitureHeight").value === "" ? null : Number($("furnitureHeight").value);
    const elevation = $("furnitureElevation").value === "" ? 0 : Number($("furnitureElevation").value);
    if (![length,depth].every(value => Number.isFinite(value) && value > 0) ||
        (height !== null && (!Number.isFinite(height) || height < 0)) ||
        !Number.isFinite(elevation) || elevation < 0) {
      status.textContent = "Enter valid furniture dimensions.";
      return;
    }
    const candidate = {
      id: "f" + Date.now() + Math.floor(Math.random()*1000), name,
      lengthIn:length, depthIn:depth, heightIn:height, elevationIn:elevation, rotation:0,
      xIn:(roomWidth-length)/2, yIn:(roomDepth-depth)/2
    };
    if (!validPlacement(candidate)) {
      status.textContent = "This item overlaps a door/window clearance area, another item, or does not fit at the centre. Move existing items or reduce its size.";
      return;
    }
    currentItems().push(candidate);
    save();
    setSelected(candidate.id);
  });
  $("updateFurniture").addEventListener("click", () => {
    const item = currentItems().find(entry => entry.id === selectedId);
    if (!item) return;
    const length = Number($("selectedLength").value), depth = Number($("selectedWidth").value);
    const height = $("selectedHeight").value === "" ? null : Number($("selectedHeight").value);
    const elevation = $("selectedElevation").value === "" ? 0 : Number($("selectedElevation").value);
    const candidate = {...item,lengthIn:length,depthIn:depth,heightIn:height,elevationIn:elevation};
    if (![length,depth].every(value => Number.isFinite(value) && value > 0) ||
        (height !== null && (!Number.isFinite(height) || height < 0)) ||
        !Number.isFinite(elevation) || elevation < 0 ||
        !validPlacement(candidate,item.id)) {
      status.textContent = "The updated size overlaps a door/window clearance area, another item, or extends outside the room.";
      return;
    }
    Object.assign(item,candidate);
    save(); setSelected(item.id);
  });
  $("rotateFurniture").addEventListener("click", () => {
    const item = currentItems().find(entry => entry.id === selectedId);
    if (!item) return;
    const before = dimensions(item);
    const candidate = {...item,rotation:((item.rotation||0)+90)%180};
    const after = dimensions(candidate);
    // Rotate around the furniture centre, not its southwest corner.
    candidate.xIn = item.xIn + (before.width - after.width) / 2;
    candidate.yIn = item.yIn + (before.depth - after.depth) / 2;
    if (!validPlacement(candidate,item.id)) {
      status.textContent = "The rotated item would overlap or extend outside the room.";
      return;
    }
    Object.assign(item,candidate);
    save(); setSelected(item.id);
  });
  $("deleteFurniture").addEventListener("click", () => {
    const index = currentItems().findIndex(entry => entry.id === selectedId);
    if (index < 0) return;
    currentItems().splice(index,1);
    save(); setSelected(null);
  });

  canvas.addEventListener("pointermove", event => {
    if (!dragState) return;
    const dx = (event.clientX-dragState.startX) * (roomWidth+48) / dragState.rect.width;
    const dy = (event.clientY-dragState.startY) * (roomDepth+48) / dragState.rect.height;
    dragState.group.setAttribute("transform","translate(" + dx + " " + dy + ")");
  });
  window.addEventListener("pointerup", event => {
    if (!dragState) return;
    const item = currentItems().find(entry => entry.id === dragState.id);
    if (item) {
      const rect = dragState.rect;
      const dx = (event.clientX-dragState.startX) * (roomWidth+48) / rect.width;
      const dy = (event.clientY-dragState.startY) * (roomDepth+48) / rect.height;
      const candidate = {...item,xIn:dragState.baseX+dx,yIn:dragState.baseY-dy};
      if (validPlacement(candidate,item.id)) {
        Object.assign(item,candidate); save();
      } else {
        status.textContent = "Furniture must stay inside the room and cannot overlap another item or a door/window clearance area.";
      }
    }
    dragState = null;
    render();
  });

  loadRoom();
});