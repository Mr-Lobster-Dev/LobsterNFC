// ==========================================
// STATE MANAGEMENT & INITIALIZATION
// ==========================================
let isScanning = false;
let ndefReader = null;
let abortController = null;
let currentLocation = null;
let scanHistory = JSON.parse(localStorage.getItem('lobster_nfc_history') || '[]');
// Initialize icons and environment checks on load
window.addEventListener('DOMContentLoaded', () => {
lucide.createIcons();
checkNFCSupport();
refreshLocation();
renderHistory();
});
// ==========================================
// CUSTOM TOAST NOTIFICATION SYSTEM (DYNAMIC ISLAND STYLE)
// ==========================================
function showToast(message, type = 'info') {
const container = document.getElementById('toast-container');
const toast = document.createElement('div');
const colors = {
info: 'bg-slate-800/85 border-slate-700/80 text-slate-100',
success: 'bg-emerald-950/85 border-emerald-700/70 text-emerald-200',
warning: 'bg-amber-950/85 border-amber-700/70 text-amber-200',
error: 'bg-rose-950/85 border-rose-700/70 text-rose-200'
};
const icons = {
info: 'info',
success: 'check-circle-2',
warning: 'alert-triangle',
error: 'x-circle'
};
toast.className = pointer-events-auto flex items-center gap-3 px-4 py-3 border text-xs font-medium transform translate-y-3 scale-95 opacity-0 ${colors[type]};
toast.innerHTML = <i data-lucide="${icons[type]}" class="w-4 h-4 shrink-0"></i> <span class="flex-1 leading-snug">${message}</span>;
container.appendChild(toast);
lucide.createIcons({ root: toast });
requestAnimationFrame(() => {
toast.classList.remove('translate-y-3', 'scale-95', 'opacity-0');
});
setTimeout(() => {
toast.classList.add('opacity-0', 'translate-y-2', 'scale-95');
setTimeout(() => toast.remove(), 350);
}, 4200);
}
// ==========================================
// HARDWARE & GEOLOCATION CAPABILITY CHECKS
// ==========================================
function checkNFCSupport() {
const badge = document.getElementById('nfc-status-badge');
const dot = document.getElementById('nfc-status-dot');
const text = document.getElementById('nfc-status-text');
const protocolBadge = document.getElementById('protocol-badge');
if (window.isSecureContext) {
protocolBadge.textContent = 'HTTPS SECURE';
protocolBadge.classList.add('text-emerald-400', 'border-emerald-500/30', 'bg-emerald-500/10');
} else {
protocolBadge.textContent = 'INSECURE HTTP';
protocolBadge.classList.add('text-rose-400', 'border-rose-500/30', 'bg-rose-500/10');
}
if ('NDEFReader' in window) {
dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
text.textContent = 'Web NFC Ready';
badge.classList.add('border-emerald-500/30', 'bg-emerald-500/10', 'text-emerald-300');
} else {
dot.className = 'w-2 h-2 rounded-full bg-rose-400';
text.textContent = 'Web NFC Unsupported';
badge.classList.add('border-rose-500/30', 'bg-rose-500/10', 'text-rose-300');
}
}
function refreshLocation() {
const display = document.getElementById('current-gps-display');
const gpsEnabled = document.getElementById('gps-toggle').checked;
if (!gpsEnabled) {
display.textContent = 'GPS Tagging Disabled';
currentLocation = null;
return;
}
if (!('geolocation' in navigator)) {
display.textContent = 'Geolocation API unavailable';
currentLocation = null;
return;
}
display.textContent = 'Acquiring live GPS fix...';
navigator.geolocation.getCurrentPosition(
(pos) => {
currentLocation = {
lat: pos.coords.latitude.toFixed(6),
lng: pos.coords.longitude.toFixed(6),
accuracy: Math.round(pos.coords.accuracy)
};
display.textContent = ${currentLocation.lat}°, ${currentLocation.lng}° (±${currentLocation.accuracy}m);
},
(err) => {
currentLocation = null;
if (err.code === err.PERMISSION_DENIED) {
display.textContent = 'GPS permission denied by user';
showToast('Location permission denied. Enable location access to log scan coordinates.', 'warning');
} else {
display.textContent = 'Unable to acquire GPS signal';
}
},
{ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
);
}
document.getElementById('gps-toggle').addEventListener('change', refreshLocation);
// ==========================================
// LIVE WEB NFC SCANNING & RECORD DECODING
// ==========================================
function decodeNDEFRecord(record) {
const textDecoder = new TextDecoder();
let decodedData = '';
let extraMeta = {};
try {
if (record.recordType === 'text') {
const decoder = new TextDecoder(record.encoding || 'utf-8');
decodedData = decoder.decode(record.data);
if (record.lang) {
extraMeta.lang = record.lang;
}
} else if (record.recordType === 'url' || record.recordType === 'absolute-url') {
decodedData = textDecoder.decode(record.data);
} else if (record.recordType === 'mime') {
decodedData = textDecoder.decode(record.data);
} else if (record.recordType === 'smart-poster') {
const subRecords = [];
if (record.toRecords) {
for (const sub of record.toRecords()) {
subRecords.push(decodeNDEFRecord(sub));
}
}
decodedData = subRecords.map(s => [${s.recordType.toUpperCase()}] ${s.data}).join('\n') || 'Smart Poster Container';
} else if (record.recordType === 'empty') {
decodedData = '[Empty NDEF Record]';
} else {
const rawText = textDecoder.decode(record.data);
const isPrintable = /^[\x20-\x7E\r\n\t]+$/.test(rawText);
if (isPrintable && rawText.length > 0) {
decodedData = rawText;
} else {
const bytes = new Uint8Array(record.data.buffer, record.data.byteOffset, record.data.byteLength);
decodedData = Array.from(bytes).map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}
}
} catch (e) {
decodedData = [Raw Binary: ${record.data ? record.data.byteLength : 0} bytes];
}
return {
recordType: record.recordType,
mediaType: record.mediaType || (record.lang ? lang=${record.lang} : 'N/A'),
id: record.id || null,
data: decodedData,
...extraMeta
};
}
async function toggleScan() {
if (isScanning) {
stopScan();
return;
}
if (!window.isSecureContext) {
showToast('Web NFC requires HTTPS. Please open LobsterNFC via your Vercel HTTPS link.', 'error');
return;
}
if (!('NDEFReader' in window)) {
showToast('Web NFC is not supported on this device/browser. Please use Chrome on Android with NFC enabled.', 'error');
return;
}
try {
ndefReader = new NDEFReader();
abortController = new AbortController();
await ndefReader.scan({ signal: abortController.signal });
setScanningUI(true);
showToast('NFC Antenna active. Hold a physical NFC tag near the back of your phone.', 'success');
ndefReader.addEventListener('readingerror', () => {
showToast('Tag read error — hold the NFC tag steady against the sensor for 1 second.', 'error');
});
ndefReader.addEventListener('reading', ({ message, serialNumber }) => {
// Refresh GPS right at the moment of tag detection if enabled
if (document.getElementById('gps-toggle').checked && 'geolocation' in navigator) {
navigator.geolocation.getCurrentPosition(
(pos) => {
currentLocation = {
lat: pos.coords.latitude.toFixed(6),
lng: pos.coords.longitude.toFixed(6),
accuracy: Math.round(pos.coords.accuracy)
};
document.getElementById('current-gps-display').textContent = ${currentLocation.lat}°, ${currentLocation.lng}° (±${currentLocation.accuracy}m);
},
() => {},
{ enableHighAccuracy: true, timeout: 4000, maximumAge: 5000 }
);
}
const parsedRecords = [];
if (message && message.records) {
for (const record of message.records) {
parsedRecords.push(decodeNDEFRecord(record));
}
}
// Haptic feedback pulse
if ('vibrate' in navigator) {
navigator.vibrate([45, 30, 65]);
}
// Trigger optical scan capture flash on inspector card
triggerOpticalScanFlash();
showToast('Physical NFC tag detected and decoded!', 'success');
processScannedTag({
serialNumber: serialNumber ? serialNumber.toUpperCase() : 'Unavailable',
records: parsedRecords,
tech: parsedRecords.length > 0 ? 'NDEF Formatted Tag' : 'Raw / Unformatted Tag'
});
});
} catch (error) {
setScanningUI(false);
if (error.name === 'NotAllowedError') {
showToast('NFC permission denied. Allow NFC access in browser site settings.', 'error');
} else if (error.name === 'NotSupportedError') {
showToast('NFC adapter is turned off or unavailable on this device.', 'error');
} else {
showToast(NFC Hardware Error: ${error.message}, 'error');
}
}
}
function triggerOpticalScanFlash() {
const inspectorPanel = document.getElementById('inspector-panel');
if (!inspectorPanel) return;
inspectorPanel.classList.remove('scan-success-flash');
void inspectorPanel.offsetWidth; // Force DOM reflow to restart animation
inspectorPanel.classList.add('scan-success-flash');
}
function stopScan() {
if (abortController) {
abortController.abort();
abortController = null;
}
setScanningUI(false);
showToast('NFC Scanner stopped.', 'info');
}
function setScanningUI(active) {
isScanning = active;
const btn = document.getElementById('scan-btn');
const label = document.getElementById('scan-btn-label');
const ring1 = document.getElementById('radar-ring-1');
const ring2 = document.getElementById('radar-ring-2');
const instruction = document.getElementById('scanner-instruction');
if (active) {
label.textContent = 'Stop Scan';
btn.classList.add('ring-4', 'ring-indigo-400/50');
ring1.classList.remove('hidden');
ring2.classList.remove('hidden');
instruction.innerHTML = '<span class="text-indigo-400 font-medium">RF Field Active —</span> Hold physical NFC tag against device sensor.';
} else {
label.textContent = 'Start Scan';
btn.classList.remove('ring-4', 'ring-indigo-400/50');
ring1.classList.add('hidden');
ring2.classList.add('hidden');
instruction.innerHTML = 'Tap <strong class="text-slate-200">Start Scan</strong> and hold the back of your device near a physical NFC tag.';
}
}
// ==========================================
// PURPOSE IDENTIFICATION & DECODING ENGINE
// ==========================================
function identifyTagPurpose(tagData) {
const { records } = tagData;
if (!records || records.length === 0 || (records.length === 1 && records[0].recordType === 'empty')) {
return {
title: 'Access Control / Hardware UID Token',
description: 'No public NDEF payload present. This tag operates via its hardware Serial UID—commonly used for door keycards, transit passes, or inventory tracking.',
icon: 'shield-alert',
color: 'amber',
action: null
};
}
const primary = records[0];
const content = primary.data || '';
// 1. Check for URL / Smart Poster
if (
primary.recordType === 'url' ||
primary.recordType === 'absolute-url' ||
primary.recordType === 'smart-poster' ||
content.startsWith('http://') ||
content.startsWith('https://')
) {
const urlMatch = content.match(/https?://[^\s]+/);
const targetUrl = urlMatch ? urlMatch[0] : content;
const lower = targetUrl.toLowerCase();
const isPaymentOrMenu = lower.includes('pay') || lower.includes('checkout') || lower.includes('menu') || lower.includes('order');
