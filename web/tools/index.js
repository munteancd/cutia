// Raftul de unelte. O unealtă nouă = un fișier în web/tools/ care exportă
// { id, name, icon, description, mount(el) } + o linie aici și una în grupe.js.
import semnatura from "./semnatura.js";
import pozepdf from "./pozepdf.js";
import micsoreaza from "./micsoreaza.js";
import poze from "./poze.js";
import ocr from "./ocr.js";
import diacritice from "./diacritice.js";
import salariu from "./salariu.js";
import tva from "./tva.js";
import zile from "./zile.js";
import procente from "./procente.js";
import timer from "./timer.js";
import qr from "./qr.js";
import unitati from "./unitati.js";
import paginipdf from "./paginipdf.js";
import vector from "./vector.js";
import restaurare from "./restaurare.js";
import curat from "./curat.js";
import filigran from "./filigran.js";
import pozaact from "./pozaact.js";
import costprint from "./costprint.js";
import { ascunde, sageti } from "./capturi.js";
import qrcitire from "./qrcitire.js";
import deblocare from "./deblocare.js";
import video from "./video.js";
import sunet from "./sunet.js";
import exerseaza from "./exerseaza.js";
import acordaj from "./acordaj.js";
import voce from "./voce.js";
import microfon from "./microfon.js";
import fundal from "./fundal.js";
import colaj from "./colaj.js";

export const TOOLS = [costprint, semnatura, pozepdf, paginipdf, deblocare, micsoreaza, poze, fundal, colaj, curat, ascunde, sageti, filigran, restaurare, pozaact, vector, video, sunet, exerseaza, acordaj, voce, microfon, ocr, qr, qrcitire, diacritice, salariu, tva, zile, procente, timer, unitati];
