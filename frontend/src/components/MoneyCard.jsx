// MASTER I 1B.9: one Yes or No before a connected service costs more than a few rupees. No: another brain does it.
import { answerMoney } from '../lib/brain.js';
import YesNo from './YesNo.jsx';

// the card goes away when the server says that the question is answered
export default function MoneyCard({ question }) {
  return <YesNo label="Question about money" text={question.text} colour="rgba(255,200,87,.5)" onAnswer={(yes) => answerMoney(question.id, yes)} />;
}
