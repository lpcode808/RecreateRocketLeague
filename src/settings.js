// Preferences survive a reload. Storage can be blocked or corrupt; neither may stop play.
const KEY='champions-field',DEFAULTS={quality:null,muted:false,camera:'chase',mode:'bot',difficulty:'pro'};
const ALLOWED={quality:['high','performance'],muted:[true,false],camera:['chase','ball'],mode:['bot','free'],difficulty:['rookie','pro','allstar']};
export function loadSettings(storage){
  const settings={...DEFAULTS};
  try{const saved=JSON.parse(storage.getItem(KEY));for(const key of Object.keys(ALLOWED))if(ALLOWED[key].includes(saved?.[key]))settings[key]=saved[key];}catch{}
  return settings;
}
export function saveSettings(storage,settings){
  try{storage.setItem(KEY,JSON.stringify(Object.fromEntries(Object.keys(DEFAULTS).map(k=>[k,settings[k]]))));}catch{}
}
