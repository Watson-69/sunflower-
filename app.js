(() => {
  "use strict";
  const canvas = document.getElementById("ascii-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const stageFrame = document.getElementById("stage-frame");
  const state = { imgWidth: 0, imgHeight: 0, pixels: null, cols: 0, rows: 0, cellW: 8, cellH: 14, offsetX: 0, offsetY: 0, dpr: 1, cells: [] };

  function loadSourceImage() {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const off = document.createElement("canvas");
        off.width = img.width;
        off.height = img.height;
        const octx = off.getContext("2d");
        octx.drawImage(img, 0, 0);
        state.imgWidth = img.width;
        state.imgHeight = img.height;
        state.pixels = octx.getImageData(0, 0, img.width, img.height).data;
        resolve();
      };
      img.onerror = reject;
      img.src = window.FLOWER_IMAGE_DATA;
    });
  }

  function init() {
    loadSourceImage().then(() => {
      new ResizeObserver(() => {
        const rect = stageFrame.getBoundingClientRect();
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
        ctx.fillStyle = "#080705";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }).observe(stageFrame);
    });
  }
  init();
})();
