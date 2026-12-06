const STORAGE_KEY = "familyHomePlannerRoomsV3";
window.HomeModel = { layout: [] };

async function loadHomeModel() {
  try {
    const response = await fetch("data/home.json");
    if (!response.ok) throw new Error("Home model unavailable");
    const model = await response.json();
    const rooms = model.rooms || [];
    const maxArchitecturalY = Math.max(
    ...rooms.map(room => room.architecturalYin + room.depthIn)
    );
    let savedWallDefaults = null;
    try {
      const saved = localStorage.getItem("homePlannerWallDefaultsV1");
      if (saved) savedWallDefaults = JSON.parse(saved);
    } catch (error) {
      console.warn("Unable to read saved wall settings:", error);
    }

    window.HomeModel = {
      ...model,
      wallDefaults: { ...(model.wallDefaults || {}), ...(savedWallDefaults || {}) },
      layout: rooms.map(room => ({
      id: room.id,
      xIn: room.architecturalXin,
      yIn: room.architecturalYin,
      widthIn: room.widthIn,
      depthIn: room.depthIn,
      placementStatus: room.placementStatus
      }))
    };
    return model.rooms || [];
  } catch (error) {
    console.error("Unable to load home model:", error);
    return [];
  }
}

async function loadRooms() {
  const initial = await loadHomeModel();
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        // Apply the new shared-wall coordinate baseline once while preserving
        // locally edited room data and wall settings.
        const geometryVersion = window.HomeModel?.layoutGeometryVersion || 1;
        const merged = initial.map(base => {
          const savedRoom = parsed.find(r => r.id === base.id) || {};
          const room = { ...base, ...savedRoom };
          if ((savedRoom.layoutGeometryVersion || 0) < geometryVersion) {
            delete room.layoutXIn;
            delete room.layoutYIn;
            room.xIn = base.xIn;
            room.yIn = base.yIn;
            room.architecturalXin = base.architecturalXin;
            room.architecturalYin = base.architecturalYin;
          }
          room.layoutGeometryVersion = geometryVersion;
          return room;
        });
        return merged.concat(parsed
          .filter(r => !initial.some(base => base.id === r.id))
          .map(room => ({ ...room, layoutGeometryVersion: geometryVersion })));
      }
    }
  } catch (error) {
    console.error("Unable to read saved rooms:", error);
  }
  return initial;
}

function saveRooms(rooms) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms));
    return true;
  } catch (error) {
    console.error("Unable to save changes in this browser:", error);
    alert("Unable to save changes in this browser.");
    return false;
  }
}
