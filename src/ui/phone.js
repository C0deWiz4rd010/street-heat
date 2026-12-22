// The job phone's list (rules: game/phone.js).
import { inputDevice, promptKey, promptVersion } from "../inputGlyphs.js";
import { setClass, setText } from "./dom.js";
import { NUM, keyChanged } from "./format.js";

export const PHONE_MARKUP = `
    <div id="phone" data-hud-block="phone" role="group" aria-label="Aufträge">
        <div class="label">Aufträge</div>
        <div id="phoneNote"></div>
        <button type="button" class="phone-offer" id="phoneOffer0" data-offer="0"></button>
        <button type="button" class="phone-offer" id="phoneOffer1" data-offer="1"></button>
        <button type="button" class="phone-offer" id="phoneOffer2" data-offer="2"></button>
    </div>
`;

const OFFER_HANDLES = ["phoneOffer0", "phoneOffer1", "phoneOffer2"];

/** Two lines: the key that picks it (not on touch) with the job, then where, what it pays and the heat. */
export function offerText(offer, index, device = inputDevice()) {
    const key = device === "touch" ? "" : `[${promptKey(`job${index + 1}`, device)}] `;
    const heat = offer.minimumHeat > 0 ? `ab Heat ${offer.minimumHeat}` : "ohne Heat";
    return `${key}${offer.title}${offer.current ? " (läuft)" : ""}\n${offer.districtName} · $${NUM.format(offer.pay)} · ${heat}`;
}

export function renderPhone(ui, state, hud) {
    const phone = state.phone;
    setClass(ui.phone, "show", phone.open);
    if (!phone.open) return;
    setText(ui.phoneNote, phone.note);
    setClass(ui.phone, "locked", Boolean(phone.note));
    if (!keyChanged(hud.keys.phone, phone.offers, promptVersion())) return;
    for (let i = 0; i < OFFER_HANDLES.length; i += 1) {
        const offer = phone.offers[i];
        const element = ui[OFFER_HANDLES[i]];
        setText(element, offer ? offerText(offer, i) : "");
        setClass(element, "current", Boolean(offer?.current));
    }
}
