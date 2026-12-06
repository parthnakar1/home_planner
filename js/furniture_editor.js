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
    setSelected(null);
    status.textContent = "";
  }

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