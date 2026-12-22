// The UI's public handle; the components live in src/ui/ (one module per screen or area).
export { mountHud } from "./ui/mount.js";
export { HUD_HZ, renderHud } from "./ui/render.js";
export { createResultsPress, isCounting, showGameOver, skipCount } from "./ui/results.js";
export { closeModal, closeTopModal, isModalOpen, openModal, topModalPanel } from "./ui/modal.js";
export { renderControls } from "./ui/controls.js";
