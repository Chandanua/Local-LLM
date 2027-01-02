// Settings: one window, a list of tabs on the left. Every tab is a small file in src/settings/.
import Alerts from '../settings/Alerts.jsx';
import Appearance from '../settings/Appearance.jsx';
import Brain from '../settings/Brain.jsx';
import Character from '../settings/Character.jsx';
import Customise from '../settings/Customise.jsx';
import Kit from '../settings/Kit.jsx';
import Memory from '../settings/Memory.jsx';
import Voice from '../settings/Voice.jsx';
import { Icon } from '../look/icons.jsx';
import { Dialog } from '../look/parts.jsx';

// more: other words that find the tab in the search box
export const TABS = {
  appearance: { name: 'Appearance', icon: 'drop', more: 'theme colour accent dark light size motion', Page: Appearance },
  customise: { name: 'Customise', icon: 'sliders', more: 'name font corners width sidebar order hide shortcuts keys sounds volume greeting my look export import', Page: Customise },
  character: { name: 'Character', icon: 'flame', more: 'spice jokes tone serious funny', Page: Character },
  kit: { name: 'Kit', icon: 'paw', more: 'pet fox red panda desktop follow mouse stay run around size hide', Page: Kit },
  voice: { name: 'Voice', icon: 'mic', more: 'speak read aloud listen microphone', Page: Voice },
  memory: { name: 'Memory', icon: 'mark', more: 'remember forget facts what he knows', Page: Memory },
  brain: { name: 'Brain', icon: 'chip', more: 'model offline online free money limit key claude gemini openai homework', Page: Brain },
  alerts: { name: 'Alerts and sites', icon: 'clock', more: 'quiet hours notifications blocked websites', Page: Alerts },
};

export default function SettingsDialog({ tab, onTab, onClose, onEdit, onOpenChat }) {
  const id = TABS[tab] ? tab : 'appearance'; const { name, Page } = TABS[id];
  return (
    <Dialog className="set" label="Settings" onClose={onClose}>
      <nav aria-label="Settings">
        <h2>Settings</h2>
        {Object.entries(TABS).map(([k, t]) => <button key={k} type="button" className={`it ${k === id ? 'sel' : ''}`} aria-current={k === id ? 'page' : undefined} onClick={() => onTab(k)}><Icon name={t.icon} /><span>{t.name}</span></button>)}
      </nav>
      <button type="button" className="ic x" aria-label="Close settings" title="Close" onClick={onClose}><Icon name="x" /></button>
      <div className="body" key={id} data-testid={`settings-${id}`}><h2 className="big">{name}</h2><Page onEdit={onEdit} onOpenChat={onOpenChat} /></div>
    </Dialog>
  );
}
