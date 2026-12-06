document.addEventListener("DOMContentLoaded", async () => {
  const host = document.getElementById("home3dCanvas");
  if (!host) return;
  await RoomManager.initialize();
  const restoreSettings = () => {
    try {
      const savedOpenings = localStorage.getItem("homePlannerOpeningsV1");
      if (savedOpenings) HomeModel.openings = JSON.parse(savedOpenings);
      const savedWalls = localStorage.getItem("homePlannerWallDefaultsV1");
      if (savedWalls) HomeModel.wallDefaults = { ...(HomeModel.wallDefaults || {}), ...JSON.parse(savedWalls) };
    } catch (error) {
      console.warn("Unable to restore saved 3D settings:", error);
    }
    HomeModel.openings = HomeModel.openings || { doors: [], windows: [], openConnections: [] };
  };
  restoreSettings();
  Home3D.render();
  document.getElementById("refresh3dModel")?.addEventListener("click", async () => {
    host.textContent = "Refreshing model…";
    await RoomManager.initialize();
    restoreSettings();
    Home3D.render();
  });
});
