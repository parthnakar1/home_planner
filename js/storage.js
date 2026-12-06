
const STORAGE_KEY = "familyHomePlannerRoomsV2";

async function loadInitialRooms() {
  try {
    const response = await fetch("data/home.json");
    if (!response.ok) throw new Error("Blueprint unavailable");

    const blueprint = await response.json();
    return blueprint.rooms;
  } catch (error) {
    console.error("Unable to load home blueprint:", error);
    return [];
  }
}

async function loadRooms() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (error) {
    console.error("Unable to read saved rooms:", error);
  }

  return await loadInitialRooms();
}

function saveRooms(rooms) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rooms));
    return true;
  } catch (error) {
    console.error("Unable to save rooms:", error);
    alert("Unable to save changes in this browser.");
    return false;
  }
}
