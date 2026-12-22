// MASTER I 1B.5: the one question, once, at the moment a bigger brain is needed. Yes: big brains on the internet may think for him. No: this laptop
// only. Settings > Brain changes it later.
import { brainProblem, saveBrain } from '../lib/brain.js';
import YesNo from './YesNo.jsx';

export default function BrainCard({ onDone }) {
  const answer = async (cloud) => {
    if (!(await saveBrain({ cloud }))) return brainProblem();
    onDone(cloud);
    return '';
  };
  return <YesNo label="Question about big brains" text="Use big brains on the internet? They see what you ask." onAnswer={answer} />;
}
