window.HomeWalkthrough = {
  camera: null,
  keys: new Set(),
  frame: null,
  canvas: null,
  context: null,
  model: null,
  surfaces: [],
  collisionRects: [],
  bound: false,
  reset() {
    const model = window.HomeModel;
    const rooms = window.RoomManager && RoomManager.rooms || [];
    const layout = model && model.layout || [];
    const living = rooms.find(r => r.type === "Living Room") || rooms[0];
    const slot = layout.find(r => living && r.id === living.id) || layout[0];
    if (!slot) return;
    let x = slot.xIn + slot.widthIn / 2;
    let y = slot.yIn + slot.depthIn / 2;
    let angle = Math.PI / 2;
    const connections = model.openings && model.openings.openConnections || [];
    const connection = connections.find(item =>
      item.between && item.between.includes(slot.id) &&
      (item.fullyOpen === true || item.kind === "open-boundary" || item.widthIn)
    );
    if (connection) {
      const otherId = connection.between.find(id => id !== slot.id);
      const other = layout.find(item => item.id === otherId);
      if (other) {
        const overlapX = Math.max(0, Math.min(slot.xIn+slot.widthIn,other.xIn+other.widthIn)-Math.max(slot.xIn,other.xIn));
        const overlapY = Math.max(0, Math.min(slot.yIn+slot.depthIn,other.yIn+other.depthIn)-Math.max(slot.yIn,other.yIn));
        const gapNorth = other.yIn-(slot.yIn+slot.depthIn);
        const gapSouth = slot.yIn-(other.yIn+other.depthIn);
        const gapEast = other.xIn-(slot.xIn+slot.widthIn);
        const gapWest = slot.xIn-(other.xIn+other.widthIn);
        const openWidth = Number(connection.widthIn) || Math.min(overlapX,overlapY);
        if (overlapX > 0 && gapNorth >= -0.01 && gapNorth <= 12) {
          const start = connection.position === "east-end" ? slot.xIn+slot.widthIn-openWidth : slot.xIn;
          x = Math.max(slot.xIn+10,Math.min(slot.xIn+slot.widthIn-10,start+openWidth/2));
          y = slot.yIn+slot.depthIn-36; angle = Math.PI/2;
        } else if (overlapX > 0 && gapSouth >= -0.01 && gapSouth <= 12) {
          const start = connection.position === "east-end" ? slot.xIn+slot.widthIn-openWidth : slot.xIn;
          x = Math.max(slot.xIn+10,Math.min(slot.xIn+slot.widthIn-10,start+openWidth/2));
          y = slot.yIn+36; angle = -Math.PI/2;
        } else if (overlapY > 0 && gapEast >= -0.01 && gapEast <= 12) {
          y = Math.max(slot.yIn+10,Math.min(slot.yIn+slot.depthIn-10,slot.yIn+slot.depthIn/2));
          x = slot.xIn+slot.widthIn-36; angle = 0;
        } else if (overlapY > 0 && gapWest >= -0.01 && gapWest <= 12) {
          y = slot.yIn+slot.depthIn/2;
          x = slot.xIn+36; angle = Math.PI;
        }
      }
    }
    this.camera = { x, y, angle, height: 60, roomId: slot.id };
    this.draw();
  },
  bind() {
    if (this.bound) return;
    this.bound = true;
    document.addEventListener("keydown", event => {
      if (Home3D.mode !== "walk" || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
      const key = event.key.toLowerCase();
      if (["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright"].includes(key)) {
        event.preventDefault();
        this.keys.add(key);
        this.startLoop();
      }
    });
    document.addEventListener("keyup", event => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener("blur", () => this.keys.clear());
    document.addEventListener("mousemove", event => {
      if (Home3D.mode !== "walk" || !this.camera || document.pointerLockElement !== this.canvas) return;
      this.camera.angle += event.movementX * 0.0025;
      this.draw();
    });
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement !== this.canvas && this.canvas) this.canvas.classList.remove("walk-pointer-locked");
      else if (this.canvas) this.canvas.classList.add("walk-pointer-locked");
    });
  },
  render(host, model) {
    this.model = model;
    const rooms = RoomManager.rooms || [];
    const layout = model.layout || [];
    const walls = HomeGeometry.generateWallSegments(
      layout.map(slot => ({ ...slot, wallEdits: (rooms.find(r => r.id === slot.id) || {}).wallEdits || {} })),
      model
    );
    const roomFor = id => rooms.find(r => r.id === id);
    const roomHeight = id => RoomManager.parseDimensionInches((roomFor(id) || {}).height) ||
      Number(model.ceilingHeightIn) || 120;
    this.surfaces = walls.map(wall => {
      const half = wall.thicknessIn / 2;
      const x1 = Math.min(wall.start.xIn, wall.end.xIn) - (wall.orientation === "vertical" ? half : 0);
      const x2 = Math.max(wall.start.xIn, wall.end.xIn) + (wall.orientation === "vertical" ? half : 0);
      const y1 = Math.min(wall.start.yIn, wall.end.yIn) - (wall.orientation === "horizontal" ? half : 0);
      const y2 = Math.max(wall.start.yIn, wall.end.yIn) + (wall.orientation === "horizontal" ? half : 0);
      return { x1,x2,y1,y2,bottom:0,top:Math.max(...(wall.between || []).map(roomHeight)),kind:wall.wallType || "internal" };
    });
    this.collisionRects = this.surfaces.map(s => ({x1:s.x1,x2:s.x2,y1:s.y1,y2:s.y2}));
    (model.openings && model.openings.windows || []).forEach(item => {
      const slot = layout.find(r => r.id === item.roomId);
      if (!slot) return;
      const horizontal = item.wall === "north" || item.wall === "south";
      const start = (horizontal ? slot.xIn : slot.yIn) + Number(item.offsetIn || 0);
      const end = start + Number(item.widthIn || 0);
      const half = (Number(model.wallDefaults && model.wallDefaults.internalThicknessIn) || 4.5) / 2;
      let rect;
      if (horizontal) {
        const y = item.wall === "north" ? slot.yIn + slot.depthIn : slot.yIn;
        rect = {x1:start,x2:end,y1:y-half,y2:y+half};
      } else {
        const x = item.wall === "east" ? slot.xIn + slot.widthIn : slot.xIn;
        rect = {x1:x-half,x2:x+half,y1:start,y2:end};
      }
      this.surfaces.push({...rect,bottom:Number(item.sillHeightIn)||0,top:(Number(item.sillHeightIn)||0)+(Number(item.heightIn)||0),kind:"window"});
      this.collisionRects.push(rect);
    });
    if (!this.camera || !layout.some(r => r.id === this.camera.roomId)) this.reset();
    host.innerHTML = '<div class="walkthrough-wrap"><canvas class="walkthrough-canvas" id="homeWalkthroughCanvas" aria-label="First-person home walkthrough"></canvas><div class="walkthrough-hint">Click inside to look around · W A S D to move · Arrow keys also work · Esc releases mouse</div></div>';
    this.canvas = host.querySelector("#homeWalkthroughCanvas");
    this.context = this.canvas.getContext("2d");
    this.canvas.addEventListener("click", () => {
      if (this.canvas.requestPointerLock && document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock();
      }
    });
    let dragging = false, lastX = 0;
    this.canvas.addEventListener("mousedown", event => { dragging = true; lastX = event.clientX; });
    document.addEventListener("mouseup", () => { dragging = false; });
    document.addEventListener("mousemove", event => {
      if (!dragging || document.pointerLockElement === this.canvas || Home3D.mode !== "walk") return;
      this.camera.angle += (event.clientX - lastX) * 0.006;
      lastX = event.clientX;
      this.draw();
    });
    this.bind();
    this.resize();
    this.draw();
  },
  resize() {
    if (!this.canvas) return;
    const width = Math.max(320, this.canvas.clientWidth || 760);
    const height = 420;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.canvas.style.height = height + "px";
    this.context.setTransform(ratio,0,0,ratio,0,0);
    this.viewWidth = width;
    this.viewHeight = height;
  },
  rayBox(ox,oy,dx,dy,box) {
    let near = -Infinity, far = Infinity;
    for (const [origin,dir,min,max] of [[ox,dx,box.x1,box.x2],[oy,dy,box.y1,box.y2]]) {
      if (Math.abs(dir) < 1e-8) {
        if (origin < min || origin > max) return null;
        continue;
      }
      let a=(min-origin)/dir, b=(max-origin)/dir;
      if (a>b) [a,b]=[b,a];
      near=Math.max(near,a); far=Math.min(far,b);
      if (near>far) return null;
    }
    return far > 0 ? Math.max(0,near) : null;
  },
  draw() {
    if (!this.context || !this.camera) return;
    const ctx=this.context, w=this.viewWidth, h=this.viewHeight;
    const horizon=h*0.49, fov=Math.PI/3, focal=w/(2*Math.tan(fov/2));
    ctx.clearRect(0,0,w,h);
    const sky=ctx.createLinearGradient(0,0,0,horizon);
    sky.addColorStop(0,"#dce8ee"); sky.addColorStop(1,"#f2f0e8");
    ctx.fillStyle=sky; ctx.fillRect(0,0,w,horizon);
    const floor=ctx.createLinearGradient(0,horizon,0,h);
    floor.addColorStop(0,"#b7b2a4"); floor.addColorStop(1,"#e4dfd2");
    ctx.fillStyle=floor; ctx.fillRect(0,horizon,w,h-horizon);
    const columns=Math.ceil(w/2), columnWidth=w/columns;
    for(let i=0;i<columns;i++) {
      const cameraOffset=((i+0.5)/columns-0.5)*fov;
      const angle=this.camera.angle+cameraOffset;
      const dx=Math.cos(angle), dy=Math.sin(angle);
      let best=null, bestDistance=Infinity;
      for(const surface of this.surfaces) {
        const hit=this.rayBox(this.camera.x,this.camera.y,dx,dy,surface);
        if(hit!==null && hit>0.1 && hit<bestDistance) { best=surface; bestDistance=hit; }
      }
      if(!best) continue;
      const distance=Math.max(1,bestDistance*Math.cos(cameraOffset));
      const top=Math.max(0,horizon-(best.top-this.camera.height)*focal/distance);
      const bottom=Math.min(h,horizon+(this.camera.height-best.bottom)*focal/distance);
      if(bottom<=top) continue;
      const shade=Math.max(0.48,1-distance/1000);
      if(best.kind==="window") {
        ctx.fillStyle="rgba(91,166,199,0.76)";
        ctx.fillRect(i*columnWidth,top,columnWidth+1,bottom-top);
        ctx.strokeStyle="rgba(31,92,119,0.65)";
        ctx.lineWidth=1;
        ctx.beginPath(); ctx.moveTo(i*columnWidth,top); ctx.lineTo(i*columnWidth,bottom); ctx.stroke();
      } else {
        const base=best.kind==="external" ? [126,140,128] : [160,170,157];
        ctx.fillStyle="rgb("+base.map(v=>Math.round(v*shade)).join(",")+")";
        ctx.fillRect(i*columnWidth,top,columnWidth+1,bottom-top);
        ctx.fillStyle="rgba(255,255,255,0.08)";
        ctx.fillRect(i*columnWidth,top,columnWidth+1,Math.max(1,(bottom-top)*0.035));
      }
    }
    ctx.fillStyle="rgba(35,48,38,0.75)";
    ctx.font="12px sans-serif";
    const room=(RoomManager.rooms||[]).find(r=>r.id===this.camera.roomId);
    ctx.fillText((room?room.name:"Home")+" · first-person view",14,22);
    ctx.fillText("Click to capture mouse · Esc to release",14,h-14);
  },
  collides(x,y) {
    const radius=7;
    return this.collisionRects.some(r => {
      const px=Math.max(r.x1,Math.min(x,r.x2)), py=Math.max(r.y1,Math.min(y,r.y2));
      return Math.hypot(x-px,y-py)<radius;
    });
  },
  move(forward,sideways) {
    const speed=5;
    const dx=(Math.cos(this.camera.angle)*forward-Math.sin(this.camera.angle)*sideways)*speed;
    const dy=(Math.sin(this.camera.angle)*forward+Math.cos(this.camera.angle)*sideways)*speed;
    const nx=this.camera.x+dx, ny=this.camera.y+dy;
    if(!this.collides(nx,this.camera.y)) this.camera.x=nx;
    if(!this.collides(this.camera.x,ny)) this.camera.y=ny;
    const layout=this.model.layout||[];
    const room=layout.find(r=>this.camera.x>=r.xIn && this.camera.x<=r.xIn+r.widthIn &&
      this.camera.y>=r.yIn && this.camera.y<=r.yIn+r.depthIn);
    if(room) this.camera.roomId=room.id;
    this.draw();
  },
  startLoop() {
    if(this.frame!==null) return;
    const tick=()=>{
      this.frame=null;
      if(Home3D.mode!=="walk" || !this.keys.size) return;
      const f=(this.keys.has("w")||this.keys.has("arrowup")?1:0)-(this.keys.has("s")||this.keys.has("arrowdown")?1:0);
      const side=(this.keys.has("d")?1:0)-(this.keys.has("a")?1:0);
      if(this.keys.has("arrowleft")) this.camera.angle -= 0.035;
      if(this.keys.has("arrowright")) this.camera.angle += 0.035;
      if(f||side||this.keys.has("arrowleft")||this.keys.has("arrowright")) this.move(f,side);
      this.frame=requestAnimationFrame(tick);
    };
    this.frame=requestAnimationFrame(tick);
  }
};