
document.addEventListener("DOMContentLoaded", async () => {
  const modal = document.getElementById("roomModal");
  const form = document.getElementById("roomForm");

  // Load room data first.
  await RoomManager.initialize();

  const wallSettingsForm = document.getElementById("wallSettingsForm");
  const externalWallThickness = document.getElementById("externalWallThickness");
  const internalWallThickness = document.getElementById("internalWallThickness");
  const wallSettingsStatus = document.getElementById("wallSettingsStatus");

  function showWallSettings() {
    const defaults = HomeModel.wallDefaults || {};
    externalWallThickness.value = defaults.externalThicknessIn ?? 9;
    internalWallThickness.value = defaults.internalThicknessIn ?? 4.5;
  }

  try {
    const savedOpenings = localStorage.getItem("homePlannerOpeningsV1");
    if (savedOpenings) HomeModel.openings = JSON.parse(savedOpenings);
  } catch (error) {
    console.warn("Unable to read saved doors and windows:", error);
  }

  // Render both plans only after saved openings have been restored.
  FloorPlan.render();
  showWallSettings();

  wallSettingsForm.addEventListener("submit", event => {
    event.preventDefault();
    const external = Number(externalWallThickness.value);
    const internal = Number(internalWallThickness.value);
    if (!Number.isFinite(external) || !Number.isFinite(internal) ||
        external < 1 || external > 36 || internal < 1 || internal > 24) {
      wallSettingsStatus.textContent = "Enter valid thicknesses within the stated ranges.";
      return;
    }

    HomeModel.wallDefaults = {
      ...(HomeModel.wallDefaults || {}),
      externalThicknessIn: external,
      internalThicknessIn: internal
    };

    try {
      localStorage.setItem("homePlannerWallDefaultsV1", JSON.stringify(HomeModel.wallDefaults));
      FloorPlan.render();
      wallSettingsStatus.textContent = "Wall settings saved.";
    } catch (error) {
      wallSettingsStatus.textContent = "Could not save settings in this browser.";
    }
  });

  function closeModal() {
    modal.classList.remove("open");
    form.reset();
    RoomManager.editingId = null;
  }

  const wallSides = ["north", "south", "east", "west"];
  function populateWallEditor(room = null) {
    wallSides.forEach(side => {
      const edit = room?.wallEdits?.[side] || {};
      const lengthField = document.getElementById(`wall${side[0].toUpperCase() + side.slice(1)}Length`);
      const offsetField = document.getElementById(`wall${side[0].toUpperCase() + side.slice(1)}Offset`);
      const thicknessField = document.getElementById(`wall${side[0].toUpperCase() + side.slice(1)}Thickness`);
      lengthField.value = edit.lengthIn ?? "";
      offsetField.value = edit.offsetIn ?? 0;
      thicknessField.value = edit.thicknessIn ?? "";
    });
  }

  function openModal(room = null) {
    form.reset();

    if (room) {
      RoomManager.editingId = room.id;
      document.getElementById("modalTitle").textContent = "Edit room";
      document.getElementById("roomId").value = room.id;
      document.getElementById("roomName").value = room.name;
      document.getElementById("roomType").value = room.type;
      document.getElementById("roomLength").value = room.length || "";
      document.getElementById("roomWidth").value = room.width || "";
      document.getElementById("roomHeight").value = room.height || "";
      document.getElementById("roomNotes").value = room.notes || "";
      const slot = HomeModel.layout.find(item => item.id === room.id);
      document.getElementById("roomX").value = slot?.xIn ?? 0;
      document.getElementById("roomY").value = slot?.yIn ?? 0;
      document.getElementById("roomX").disabled = room.id === 6;
      document.getElementById("roomY").disabled = room.id === 6;
      populateWallEditor(room);
    } else {
      RoomManager.editingId = null;
      document.getElementById("modalTitle").textContent = "Add a room";
      document.getElementById("roomX").value = "";
      document.getElementById("roomY").value = "";
      document.getElementById("roomX").disabled = false;
      document.getElementById("roomY").disabled = false;
      populateWallEditor();
    }

    modal.classList.add("open");
  }

  document.getElementById("addRoomBtn")
    .addEventListener("click", () => openModal());

  document.getElementById("closeModal")
    .addEventListener("click", closeModal);

  document.getElementById("cancelBtn")
    .addEventListener("click", closeModal);

  modal.addEventListener("click", event => {
    if (event.target === modal) closeModal();
  });

  document.getElementById("roomList")
    .addEventListener("click", event => {
      const editId = event.target.dataset.edit;
      const deleteId = event.target.dataset.delete;

      if (editId) {
        const room = RoomManager.rooms.find(
          r => r.id === Number(editId)
        );
        if (room) openModal(room);
      }

      if (deleteId) {
        const id = Number(deleteId);
        const room = RoomManager.rooms.find(r => r.id === id);

        if (room && confirm(`Delete ${room.name}?`)) {
          RoomManager.remove(id);
        }
      }
    });

  // User-managed doors and windows; no opening positions are assumed.
  const openingForm = document.getElementById("openingForm");
  const openingKind = document.getElementById("openingKind");
  const openingRoom = document.getElementById("openingRoom");
  const openingWall = document.getElementById("openingWall");
  const openingOffset = document.getElementById("openingOffset");
  const openingWidth = document.getElementById("openingWidth");
  const openingHeight = document.getElementById("openingHeight");
  const openingSill = document.getElementById("openingSill");
  const openingWindowType = document.getElementById("openingWindowType");
  const openingStatus = document.getElementById("openingStatus");
  let editingOpening = null;

  HomeModel.openings = HomeModel.openings || { doors: [], windows: [], openConnections: [] };
  HomeModel.openings.doors = HomeModel.openings.doors || [];
  HomeModel.openings.windows = HomeModel.openings.windows || [];

  function populateOpeningRooms() {
    openingRoom.innerHTML = '<option value="">Choose room</option>' +
      RoomManager.rooms.map(room => '<option value="' + room.id + '">' + RoomManager.escape(room.name) + '</option>').join("");
  }
  function renderOpeningList() {
    const list = document.getElementById("openingList");
    const entries = [
      ...HomeModel.openings.doors.map(item => ({ ...item, kind: "door" })),
      ...HomeModel.openings.windows.map(item => ({ ...item, kind: "window" }))
    ];
    if (!entries.length) {
      list.innerHTML = '<p class="field-help">No doors or windows added yet.</p>';
      return;
    }
    list.innerHTML = entries.map(item => {
      const room = RoomManager.rooms.find(r => r.id === item.roomId);
      const label = (item.kind === "door" ? "Door" : "Window") + " · " +
        (room?.name || "Unknown room") + " · " + item.wall + " wall · " +
        item.offsetIn + '" from wall start · ' + item.widthIn + '" wide';
      return '<div class="opening-list-item"><span>' + RoomManager.escape(label) +
        '</span><span><button type="button" class="button secondary" data-opening-edit="' +
        item.id + '" data-opening-kind="' + item.kind + '">Edit</button> ' +
        '<button type="button" class="button danger" data-opening-delete="' +
        item.id + '" data-opening-kind="' + item.kind + '">Delete</button></span></div>';
    }).join("");
  }
  function resetOpeningForm() {
    openingForm.reset();
    editingOpening = null;
    document.getElementById("saveOpeningBtn").textContent = "Add opening";
    document.getElementById("cancelOpeningEdit").hidden = true;
    document.getElementById("windowOptions").hidden = true;
    document.getElementById("doorOptions").hidden = true;
  }
  openingKind.addEventListener("change", () => {
    document.getElementById("windowOptions").hidden = openingKind.value !== "window";
    document.getElementById("doorOptions").hidden = openingKind.value !== "door";
  });
  populateOpeningRooms();
  renderOpeningList();

  openingForm.addEventListener("submit", event => {
    event.preventDefault();
    const kind = openingKind.value, roomId = Number(openingRoom.value);
    const room = RoomManager.rooms.find(item => item.id === roomId);
    const slot = HomeModel.layout.find(item => item.id === roomId);
    const wall = openingWall.value, offsetIn = Number(openingOffset.value);
    const widthIn = Number(openingWidth.value), heightIn = Number(openingHeight.value);
    const sideLength = slot ? ((wall === "north" || wall === "south") ? slot.widthIn : slot.depthIn) : 0;
    if (!room || !slot || !["door","window"].includes(kind) ||
        !["north","south","east","west"].includes(wall) ||
        !Number.isFinite(offsetIn) || !Number.isFinite(widthIn) || !Number.isFinite(heightIn) ||
        offsetIn < 0 || widthIn <= 0 || heightIn <= 0 || offsetIn + widthIn > sideLength + 0.001) {
      openingStatus.textContent = "Check the room, wall and dimensions. The opening must fit along the selected wall.";
      return;
    }
    const collection = kind === "door" ? HomeModel.openings.doors : HomeModel.openings.windows;
    const other = kind === "door" ? HomeModel.openings.windows : HomeModel.openings.doors;
    const id = editingOpening?.id || kind + "-" + Date.now();
    if (other.some(item => item.id === id)) {
      openingStatus.textContent = "This opening ID is already in use.";
      return;
    }
    const item = { id, roomId, wall, offsetIn, widthIn, heightIn };
    if (kind === "door") {
      item.swing = document.getElementById("openingSwing").value || undefined;
      item.hinge = document.getElementById("openingHinge").value || undefined;
    } else {
      item.sillHeightIn = openingSill.value === "" ? 0 : Number(openingSill.value);
      item.type = openingWindowType.value.trim() || undefined;
      const clearanceField = document.getElementById("openingClearance");
      item.clearanceIn = clearanceField.value === "" ? 12 : Number(clearanceField.value);
      if (!Number.isFinite(item.clearanceIn) || item.clearanceIn < 0) {
        openingStatus.textContent = "Window furniture clearance must be zero or greater.";
        return;
      }
      const roomHeightIn = RoomManager.parseDimensionInches(room.height) ?? 120;
      if (!Number.isFinite(item.sillHeightIn) || item.sillHeightIn < 0 ||
          item.sillHeightIn + heightIn > roomHeightIn + 0.001) {
        openingStatus.textContent = "Sill height plus window height cannot exceed the room's ceiling height (" +
          roomHeightIn + " in).";
        return;
      }
    }
    const index = collection.findIndex(existing => existing.id === id);
    if (index >= 0) collection[index] = item; else collection.push(item);
    try {
      localStorage.setItem("homePlannerOpeningsV1", JSON.stringify(HomeModel.openings));
      openingStatus.textContent = kind === "door" ? "Door saved." : "Window saved.";
      resetOpeningForm(); renderOpeningList(); FloorPlan.render();
    } catch (error) {
      openingStatus.textContent = "Could not save this opening in the browser.";
    }
  });
  document.getElementById("cancelOpeningEdit").addEventListener("click", resetOpeningForm);
  document.getElementById("openingList").addEventListener("click", event => {
    const editId = event.target.dataset.openingEdit, deleteId = event.target.dataset.openingDelete;
    const kind = event.target.dataset.openingKind;
    if (!kind) return;
    const collection = kind === "door" ? HomeModel.openings.doors : HomeModel.openings.windows;
    if (deleteId) {
      const index = collection.findIndex(item => item.id === deleteId);
      if (index >= 0) collection.splice(index, 1);
      localStorage.setItem("homePlannerOpeningsV1", JSON.stringify(HomeModel.openings));
      renderOpeningList(); FloorPlan.render();
    }
    if (editId) {
      const item = collection.find(entry => entry.id === editId);
      if (!item) return;
      editingOpening = { id: item.id, kind };
      openingKind.value = kind; openingKind.dispatchEvent(new Event("change"));
      openingRoom.value = String(item.roomId); openingWall.value = item.wall;
      openingOffset.value = item.offsetIn; openingWidth.value = item.widthIn; openingHeight.value = item.heightIn;
      if (kind === "door") {
        document.getElementById("openingSwing").value = item.swing || "";
        document.getElementById("openingHinge").value = item.hinge || "";
      } else {
        openingSill.value = item.sillHeightIn ?? "";
        openingWindowType.value = item.type || "";
        document.getElementById("openingClearance").value = item.clearanceIn ?? 12;
      }
      document.getElementById("saveOpeningBtn").textContent = "Save changes";
      document.getElementById("cancelOpeningEdit").hidden = false;
      openingStatus.textContent = "Editing opening.";
    }
  });


  form.addEventListener("submit", event => {
    event.preventDefault();

    const data = {
      name: document.getElementById("roomName").value.trim(),
      type: document.getElementById("roomType").value,
      length: document.getElementById("roomLength").value.trim(),
      width: document.getElementById("roomWidth").value.trim(),
      height: document.getElementById("roomHeight").value.trim(),
      notes: document.getElementById("roomNotes").value.trim(),
      layoutXIn: RoomManager.editingId === 6 ? 0 :
        (document.getElementById("roomX").value === "" ? undefined : Number(document.getElementById("roomX").value)),
      layoutYIn: RoomManager.editingId === 6 ? 0 :
        (document.getElementById("roomY").value === "" ? undefined : Number(document.getElementById("roomY").value)),
      wallEdits: {}
    };

    const lengthIn = RoomManager.parseDimensionInches(data.length);
    const widthIn = RoomManager.parseDimensionInches(data.width);
    const sideLengths = { north: lengthIn, south: lengthIn, east: widthIn, west: widthIn };
    for (const side of wallSides) {
      const cap = side[0].toUpperCase() + side.slice(1);
      const lengthValue = document.getElementById(`wall${cap}Length`).value;
      const offsetValue = document.getElementById(`wall${cap}Offset`).value;
      const thicknessValue = document.getElementById(`wall${cap}Thickness`).value;
      const solidLength = lengthValue === "" ? sideLengths[side] : Number(lengthValue);
      const offset = offsetValue === "" ? 0 : Number(offsetValue);
      const thickness = thicknessValue === "" ? undefined : Number(thicknessValue);
      if (!Number.isFinite(solidLength) || solidLength < 0 ||
          !Number.isFinite(offset) || offset < 0 ||
          !Number.isFinite(sideLengths[side]) || offset + solidLength > sideLengths[side] + 0.001 ||
          (thickness !== undefined && (!Number.isFinite(thickness) || thickness < 1 || thickness > 36))) {
        alert(`Check the ${side} wall: its offset and solid length must fit within the room side, and thickness must be 1–36 inches.`);
        return;
      }
      data.wallEdits[side] = { lengthIn: solidLength, offsetIn: offset };
      if (thickness !== undefined) data.wallEdits[side].thicknessIn = thickness;
    }

    if ((data.layoutXIn !== undefined && (!Number.isFinite(data.layoutXIn) || data.layoutXIn < 0)) ||
        (data.layoutYIn !== undefined && (!Number.isFinite(data.layoutYIn) || data.layoutYIn < 0))) {
      alert("Room X and Y must be zero or greater, in inches.");
      return;
    }

    if (!data.name) return;

    if (RoomManager.editingId !== null) {
      RoomManager.update(RoomManager.editingId, data);
    } else {
      RoomManager.add(data);
    }

    closeModal();

  });
});
