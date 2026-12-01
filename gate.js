const completed = 'cards_static_quiz';

export function passedQuiz() {
  return sessionStorage.getItem(completed) === 'yes';
}

export function passQuiz() {
  sessionStorage.setItem(completed, 'yes');
}

export async function requireQuiz(page) {
  if (passedQuiz()) return;
  location.replace('./access.html?next=' + encodeURIComponent(page));
  await new Promise(() => {});
}
