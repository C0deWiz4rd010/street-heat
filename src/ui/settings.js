// Settings and confirm dialogs (wired in main.js).

export const SETTINGS_MARKUP = `
        <div id="settingsPanel" class="modal" role="dialog" aria-modal="true" aria-labelledby="settingsTitle" hidden>
            <div class="modal-card">
                <h2 id="settingsTitle">Einstellungen</h2>
                <label>Gesamtlautstärke <input type="range" id="setMaster" min="0" max="1" step="0.05"></label>
                <label>Musik <input type="range" id="setMusic" min="0" max="1" step="0.05"></label>
                <label>Effekte <input type="range" id="setSfx" min="0" max="1" step="0.05"></label>
                <label>Grafikqualität
                    <select id="setQuality">
                        <option value="auto">Automatisch</option>
                        <option value="high">Hoch</option>
                        <option value="low">Niedrig</option>
                        <option value="mobile">Mobil</option>
                    </select>
                </label>
                <label>Kamera
                    <select id="setCamera">
                        <option value="near">Nah</option>
                        <option value="normal">Normal</option>
                        <option value="far">Weit</option>
                    </select>
                </label>
                <label>Kamera-Ausrichtung
                    <select id="setCameraView">
                        <option value="chase">Verfolger</option>
                        <option value="north">Norden oben</option>
                    </select>
                </label>
                <label>Minimap-Ausrichtung
                    <select id="setMinimap">
                        <option value="auto">Wie Kamera</option>
                        <option value="north">Norden oben</option>
                    </select>
                </label>
                <label>HUD-Größe
                    <select id="setHudScale">
                        <option value="90">90 %</option>
                        <option value="100">100 %</option>
                        <option value="115">115 %</option>
                    </select>
                </label>
                <label>Kamerawackeln <input type="range" id="setShake" min="0" max="1.5" step="0.1"></label>
                <label class="check"><input type="checkbox" id="setFrameCap"> Bildrate begrenzen (30 FPS)</label>
                <label class="check"><input type="checkbox" id="setReduced"> Reduzierte Bewegung</label>
                <label class="check"><input type="checkbox" id="setMuted"> Ton aus</label>
                <fieldset class="bindings">
                    <legend>Tastenbelegung</legend>
                    <div id="bindingList"></div>
                    <button id="bindingReset" type="button">Standard</button>
                </fieldset>
                <div class="modal-actions">
                    <button type="button" id="wipeProfileBtn" class="danger">Profil löschen</button>
                    <button type="button" id="fullscreenBtn" hidden>Vollbild</button>
                    <button id="setOnboarding">Tutorial zurücksetzen</button>
                    <button id="settingsCloseBtn">Schließen</button>
                </div>
            </div>
        </div>
`;

export const CONFIRM_MARKUP = `
        <div id="confirmPanel" class="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" hidden>
            <div class="modal-card">
                <h2 id="confirmTitle">Profil löschen?</h2>
                <p>Cash, Autos, Upgrades, Ruf und Tags gehen unwiderruflich verloren.</p>
                <div class="modal-actions">
                    <button id="confirmNoBtn">Abbrechen</button>
                    <button id="confirmYesBtn" class="danger">Ja, löschen</button>
                </div>
            </div>
        </div>
`;
