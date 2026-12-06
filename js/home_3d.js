window.Home3D = {
  mode: "isometric",
  controlsReady: false,
  setMode(mode) {
    this.mode = mode === "walk" ? "walk" : "isometric";
    const iso = document.getElementById("home3dIsometric");
    const walk = document.getElementById("home3dWalk");
    if (iso) iso.setAttribute("aria-pressed", String(this.mode === "isometric"));
    if (walk) walk.setAttribute("aria-pressed", String(this.mode === "walk"));
    this.render();
  },
  bindControls() {
    if (this.controlsReady) return;
    const iso = document.getElementById("home3dIsometric");
    const walk = document.getElementById("home3dWalk");
    if (iso) iso.addEventListener("click", () => this.setMode("isometric"));
    if (walk) walk.addEventListener("click", () => this.setMode("walk"));
    const reset = document.getElementById("home3dResetCamera");
    if (reset) reset.addEventListener("click", () => {
      if (window.HomeWalkthrough) HomeWalkthrough.reset();
    });
    this.controlsReady = true;
  },
  render() {
    const host = document.getElementById("home3dCanvas");
    if (!host || !window.HomeModel || !window.RoomManager) return;
    this.bindControls();
    const model = HomeModel;
    if (this.mode === "walk") {
      if (window.HomeWalkthrough) HomeWalkthrough.render(host, model);
      return;
    }
    const rooms = RoomManager.rooms || [];
    const layout = model.layout || [];
    if (!layout.length) {
      host.innerHTML = '<p class="plan-empty">3D view is not available.</p>';
      return;
    }

    const roomFor = id => rooms.find(room => room.id === id);
    const parseHeight = room => RoomManager.parseDimensionInches(room && room.height) ||
      Number(model.ceilingHeightIn) || 120;
    const wallLayout = layout.map(slot => ({
      ...slot,
      wallEdits: (roomFor(slot.id) && roomFor(slot.id).wallEdits) || {}
    }));
    const walls = HomeGeometry.generateWallSegments(wallLayout, model);
    const openings = model.openings || {};
    const allOpenings = [
      ...(openings.doors || []).map(item => ({ ...item, kind: "door" })),
      ...(openings.windows || []).map(item => ({ ...item, kind: "window" }))
    ];
    const extThickness = Number(model.wallDefaults && model.wallDefaults.externalThicknessIn) || 9;
    const intThickness = Number(model.wallDefaults && model.wallDefaults.internalThicknessIn) || 4.5;
    const cos = Math.sqrt(3) / 2, sin = 0.5, zFactor = 0.92;
    const projectRaw = (x, y, z) => ({
      x: (x - y) * cos,
      y: -(x + y) * sin - z * zFactor
    });

    function wallLocation(item, slot) {
      const side = item.wall;
      const horizontal = side === "north" || side === "south";
      const start = Number(item.offsetIn) || 0;
      const end = start + (Number(item.widthIn) || 0);
      const sideStart = horizontal ? slot.xIn : slot.yIn;
      const sideEnd = sideStart + (horizontal ? slot.widthIn : slot.depthIn);
      const openingStart = sideStart + start;
      const openingEnd = sideStart + end;
      let neighbour = null;
      let neighbourThickness = intThickness;
      for (const other of layout) {
        if (other.id === slot.id) continue;
        let gap = Infinity, overlap = 0, opposite = false;
        if (side === "north") {
          gap = other.yIn - (slot.yIn + slot.depthIn);
          overlap = Math.min(slot.xIn + slot.widthIn, other.xIn + other.widthIn) - Math.max(slot.xIn, other.xIn);
          opposite = gap >= -0.01 && gap <= intThickness + 0.01;
        } else if (side === "south") {
          gap = slot.yIn - (other.yIn + other.depthIn);
          overlap = Math.min(slot.xIn + slot.widthIn, other.xIn + other.widthIn) - Math.max(slot.xIn, other.xIn);
          opposite = gap >= -0.01 && gap <= intThickness + 0.01;
        } else if (side === "east") {
          gap = other.xIn - (slot.xIn + slot.widthIn);
          overlap = Math.min(slot.yIn + slot.depthIn, other.yIn + other.depthIn) - Math.max(slot.yIn, other.yIn);
          opposite = gap >= -0.01 && gap <= intThickness + 0.01;
        } else if (side === "west") {
          gap = slot.xIn - (other.xIn + other.widthIn);
          overlap = Math.min(slot.yIn + slot.depthIn, other.yIn + other.depthIn) - Math.max(slot.yIn, other.yIn);
          opposite = gap >= -0.01 && gap <= intThickness + 0.01;
        }
        const specialPair = (model.specialWalls || []).find(w =>
          w.between && w.between.includes(slot.id) && w.between.includes(other.id));
        const pairThickness = Number(specialPair && specialPair.thicknessIn) || intThickness;
        if (gap >= -0.01 && gap <= pairThickness + 0.01 && overlap > 0 &&
            openingStart >= sideStart - 0.01 && openingEnd <= sideEnd + 0.01) {
          neighbour = other;
          neighbourThickness = pairThickness;
          break;
        }
      }
      const special = neighbour && (model.specialWalls || []).find(w =>
        w.between && w.between.includes(slot.id) && w.between.includes(neighbour.id));
      const edit = (roomFor(slot.id) && roomFor(slot.id).wallEdits && roomFor(slot.id).wallEdits[side]) || {};
      const thickness = Number(edit.thicknessIn) || Number(special && special.thicknessIn) ||
        (neighbour ? neighbourThickness : extThickness);
      let coordinate;
      if (side === "north") coordinate = neighbour ? (slot.yIn + slot.depthIn + neighbour.yIn) / 2 : slot.yIn + slot.depthIn + thickness / 2;
      if (side === "south") coordinate = neighbour ? (slot.yIn + neighbour.yIn + neighbour.depthIn) / 2 : slot.yIn - thickness / 2;
      if (side === "east") coordinate = neighbour ? (slot.xIn + slot.widthIn + neighbour.xIn) / 2 : slot.xIn + slot.widthIn + thickness / 2;
      if (side === "west") coordinate = neighbour ? (slot.xIn + neighbour.xIn + neighbour.widthIn) / 2 : slot.xIn - thickness / 2;
      return { horizontal, coordinate, start: openingStart, end: openingEnd, thickness, neighbour };
    }

    const projected = [];
    layout.forEach(slot => {
      [[slot.xIn,slot.yIn,0],[slot.xIn+slot.widthIn,slot.yIn,0],
       [slot.xIn+slot.widthIn,slot.yIn+slot.depthIn,0],[slot.xIn,slot.yIn+slot.depthIn,0],
       [slot.xIn,slot.yIn,parseHeight(roomFor(slot.id))]].forEach(p => projected.push(projectRaw(p[0],p[1],p[2])));
    });
    walls.forEach(wall => {
      const t = wall.thicknessIn / 2;
      const pts = wall.orientation === "horizontal"
        ? [[wall.start.xIn,wall.start.yIn-t,0],[wall.end.xIn,wall.end.yIn-t,0],[wall.start.xIn,wall.start.yIn+t,0],[wall.end.xIn,wall.end.yIn+t,0]]
        : [[wall.start.xIn-t,wall.start.yIn,0],[wall.end.xIn-t,wall.end.yIn,0],[wall.start.xIn+t,wall.start.yIn,0],[wall.end.xIn+t,wall.end.yIn,0]];
      const h = Math.max(...(wall.between || []).map(id => parseHeight(roomFor(id))));
      pts.forEach(p => { projected.push(projectRaw(p[0],p[1],0)); projected.push(projectRaw(p[0],p[1],h)); });
    });
    const minPX = Math.min(...projected.map(p => p.x)), maxPX = Math.max(...projected.map(p => p.x));
    const minPY = Math.min(...projected.map(p => p.y)), maxPY = Math.max(...projected.map(p => p.y));
    const scale = Math.min(1.15, 820 / Math.max(1,maxPX-minPX), 570 / Math.max(1,maxPY-minPY));
    const pad = 34;
    const width = (maxPX-minPX)*scale + pad*2;
    const height = (maxPY-minPY)*scale + pad*2;
    const project = (x,y,z) => {
      const p = projectRaw(x,y,z);
      return { x: pad+(p.x-minPX)*scale, y: pad+(p.y-minPY)*scale };
    };
    const pointList = pts => pts.map(p => p.x.toFixed(2)+","+p.y.toFixed(2)).join(" ");

    const markup = [];
    const floorRooms = [...layout].sort((a,b) =>
      (a.xIn+a.yIn+a.widthIn+a.depthIn/2) - (b.xIn+b.yIn+b.widthIn+b.depthIn/2));
    floorRooms.forEach(slot => {
      const room = roomFor(slot.id);
      if (!room) return;
      const corners = [
        project(slot.xIn,slot.yIn,0),
        project(slot.xIn+slot.widthIn,slot.yIn,0),
        project(slot.xIn+slot.widthIn,slot.yIn+slot.depthIn,0),
        project(slot.xIn,slot.yIn+slot.depthIn,0)
      ];
      const fill = room.type === "Washroom" ? "#e7edf0" : "#eee9dc";
      markup.push('<polygon points="'+pointList(corners)+'" fill="'+fill+'" stroke="#a4a99e" stroke-width="1.2"/>');
      const center = project(slot.xIn+slot.widthIn/2,slot.yIn+slot.depthIn/2,1);
      markup.push('<text class="home3d-label" x="'+center.x+'" y="'+center.y+'">'+FloorPlan.escape(room.name)+'</text>');
    });

    const wallHeight = wall => Math.max(...(wall.between || []).map(id => parseHeight(roomFor(id))));
    const drawWall = (orientation, coordinate, start, end, thickness, bottom, top, type) => {
      if (end-start <= 0.01 || top-bottom <= 0.01) return;
      let a,b,c,d;
      if (orientation === "horizontal") {
        a=[start,coordinate-thickness/2]; b=[end,coordinate-thickness/2];
        c=[end,coordinate+thickness/2]; d=[start,coordinate+thickness/2];
      } else {
        a=[coordinate-thickness/2,start]; b=[coordinate-thickness/2,end];
        c=[coordinate+thickness/2,end]; d=[coordinate+thickness/2,start];
      }
      const A=project(a[0],a[1],bottom), B=project(b[0],b[1],bottom);
      const C=project(c[0],c[1],bottom), D=project(d[0],d[1],bottom);
      const At=project(a[0],a[1],top), Bt=project(b[0],b[1],top);
      const Ct=project(c[0],c[1],top), Dt=project(d[0],d[1],top);
      const face1 = type === "external" ? "#9da99d" : "#b5bdb2";
      const face2 = type === "external" ? "#7e8c80" : "#929e92";
      const cap = "#d4dbd1";
      markup.push('<polygon points="'+pointList([A,B,Bt,At])+'" fill="'+face1+'" stroke="#68766b" stroke-width=".65"/>');
      markup.push('<polygon points="'+pointList([D,C,Ct,Dt])+'" fill="'+face2+'" stroke="#68766b" stroke-width=".65"/>');
      markup.push('<polygon points="'+pointList([At,Bt,Ct,Dt])+'" fill="'+cap+'" stroke="#68766b" stroke-width=".65"/>');
    };

    [...walls].sort((a,b) => {
      const av=(a.start.xIn+a.start.yIn+a.end.xIn+a.end.yIn)/2;
      const bv=(b.start.xIn+b.start.yIn+b.end.xIn+b.end.yIn)/2;
      return av-bv;
    }).forEach(wall => {
      drawWall(wall.orientation, wall.orientation === "horizontal" ? wall.start.yIn : wall.start.xIn,
        wall.orientation === "horizontal" ? wall.start.xIn : wall.start.yIn,
        wall.orientation === "horizontal" ? wall.end.xIn : wall.end.yIn,
        wall.thicknessIn,0,wallHeight(wall),wall.wallType);
    });

    allOpenings.forEach(item => {
      const slot = layout.find(room => room.id === item.roomId);
      if (!slot) return;
      const loc = wallLocation(item,slot);
      const room = roomFor(slot.id);
      const ceiling = parseHeight(room);
      const openingHeight = Number(item.heightIn) || 0;
      const sill = item.kind === "window" ? (Number(item.sillHeightIn) || 0) : 0;
      const bottom = item.kind === "window" ? sill : 0;
      const top = Math.min(ceiling, bottom+openingHeight);
      if (loc.horizontal) {
        if (item.kind === "window" && sill > 0)
          drawWall("horizontal",loc.coordinate,loc.start,loc.end,loc.thickness,0,sill,loc.neighbour ? "internal" : "external");
        if (top < ceiling)
          drawWall("horizontal",loc.coordinate,loc.start,loc.end,loc.thickness,top,ceiling,loc.neighbour ? "internal" : "external");
        const mid = (loc.start+loc.end)/2;
        const z0 = item.kind === "window" ? bottom : 0;
        const p1=project(loc.start,loc.coordinate,z0), p2=project(loc.end,loc.coordinate,z0);
        const p3=project(loc.end,loc.coordinate,top), p4=project(loc.start,loc.coordinate,top);
        markup.push('<polygon points="'+pointList([p1,p2,p3,p4])+'" class="'+(item.kind==="window"?"home3d-glass":"home3d-door")+'"/>');
      } else {
        if (item.kind === "window" && sill > 0)
          drawWall("vertical",loc.coordinate,loc.start,loc.end,loc.thickness,0,sill,loc.neighbour ? "internal" : "external");
        if (top < ceiling)
          drawWall("vertical",loc.coordinate,loc.start,loc.end,loc.thickness,top,ceiling,loc.neighbour ? "internal" : "external");
        const mid = (loc.start+loc.end)/2;
        const z0 = item.kind === "window" ? bottom : 0;
        const p1=project(loc.coordinate,loc.start,z0), p2=project(loc.coordinate,loc.end,z0);
        const p3=project(loc.coordinate,loc.end,top), p4=project(loc.coordinate,loc.start,top);
        markup.push('<polygon points="'+pointList([p1,p2,p3,p4])+'" class="'+(item.kind==="window"?"home3d-glass":"home3d-door")+'"/>');
      }
    });

    host.innerHTML = '<svg class="home3d-svg" viewBox="0 0 '+width.toFixed(1)+' '+height.toFixed(1)+'" role="img" aria-label="Isometric 3D home view">'+markup.join("")+'</svg>';
  }
};