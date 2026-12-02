import { passQuiz, passedQuiz } from './gate.js';
import { questions } from './quiz-data.js';

const get = id => document.getElementById(id);
const answer = get('access-answer');
const status = get('access-status');
let current = -1;

function proceed() {
  const target = new URLSearchParams(location.search).get('next');
  location.replace(['names.html', 'past-life.html'].includes(target) ? './' + target : './');
}

function showQuestion() {
  const index = Math.floor(Math.random() * (questions.length - Number(current >= 0)));
  current = current >= 0 && index >= current ? index + 1 : index;
  get('access-question').textContent = questions[current].prompt;
  status.textContent = '';
  answer.value = '';
}

get('access-form').addEventListener('submit', event => {
  event.preventDefault();
  if (answer.value.normalize('NFKC').trim() === questions[current].answer.normalize('NFKC').trim()) {
    passQuiz();
    proceed();
  } else {
    status.textContent = '答案不对，可以再试或换一题。';
    answer.select();
  }
});
get('access-change').addEventListener('click', () => { showQuestion(); answer.focus(); });
if (passedQuiz()) proceed();
else {
  showQuestion();
  get('access-submit').disabled = false;
  get('access-change').disabled = false;
}
