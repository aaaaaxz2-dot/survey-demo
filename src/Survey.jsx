import { useEffect, useState } from "react";
import { addDoc, collection, doc, getDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase.js";
import { QUESTIONS, SCALE, AGES, ATTENDS } from "./questions.js";

function getCohortId() {
  return (new URLSearchParams(window.location.search).get("c") || "").trim();
}

function isDone(id) {
  try {
    return localStorage.getItem("done_" + id) === "1";
  } catch (e) {
    return false;
  }
}

function markDone(id) {
  try {
    localStorage.setItem("done_" + id, "1");
  } catch (e) {
    // 저장이 막힌 휴대폰이면 그냥 넘어가요.
  }
}

function Thanks() {
  return (
    <div className="survey">
      <div className="card center-card">
        <div className="big-emoji">🙏</div>
        <h1 className="center-title">응답해 주셔서 감사합니다</h1>
        <p className="center-text">보내 주신 의견은 더 좋은 교육을 만드는 데 소중히 쓰겠습니다.</p>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="survey">
      <div className="card center-card">
        <h1 className="center-title">설문을 찾을 수 없어요</h1>
        <p className="center-text">받으신 링크가 맞는지 담당자에게 확인해 주세요.</p>
      </div>
    </div>
  );
}

export default function Survey() {
  const cohortId = getCohortId();

  const [status, setStatus] = useState(() => {
    if (!cohortId) return "notfound";
    if (isDone(cohortId)) return "done";
    return "loading";
  });
  const [cohort, setCohort] = useState(null);
  const [answers, setAnswers] = useState({});
  const [good, setGood] = useState("");
  const [wish, setWish] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (status !== "loading") return undefined;
    let off = false;
    async function load() {
      try {
        const snap = await getDoc(doc(db, "cohorts", cohortId));
        if (off) return;
        if (snap.exists()) {
          setCohort(snap.data());
          setStatus("form");
        } else {
          setStatus("notfound");
        }
      } catch (e) {
        if (!off) setStatus("notfound");
      }
    }
    load();
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pick(key, value) {
    setAnswers((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(e) {
    e.preventDefault();
    if (sending) return;
    if (isDone(cohortId)) {
      setStatus("done");
      return;
    }
    const missing =
      QUESTIONS.some((q) => !answers[q.id]) || !answers.age || !answers.attend;
    if (missing) {
      setError("별표(*) 문항에 모두 답해 주세요.");
      return;
    }
    setError("");
    setSending(true);
    try {
      const data = { cohortId };
      QUESTIONS.forEach((q) => {
        data[q.id] = answers[q.id];
      });
      data.age = answers.age;
      data.attend = answers.attend;
      data.good = good.trim().slice(0, 200);
      data.wish = wish.trim().slice(0, 200);
      data.createdAt = serverTimestamp();
      await addDoc(collection(db, "responses"), data);
      markDone(cohortId);
      setStatus("done");
      window.scrollTo(0, 0);
    } catch (err) {
      setError("보내지 못했어요. 잠시 뒤에 다시 눌러 주세요.");
      setSending(false);
    }
  }

  if (status === "loading") return null;
  if (status === "notfound") return <NotFound />;
  if (status === "done") return <Thanks />;

  const org = cohort.org && cohort.org.trim() ? cohort.org : "우리 기관";

  return (
    <div className="survey">
      <div className="hero">
        <div className="hero-org">{org}</div>
        <h1 className="hero-title">{cohort.course} 만족도 조사</h1>
        <div className="hero-sub">
          {cohort.round} · {cohort.start} ~ {cohort.end}
        </div>
      </div>

      <div className="notice">
        이름·전화번호는 묻지 않아요(익명). 응답은 교육을 좋게 만드는 데만 쓰고, 사업이 끝나면 1년
        뒤 지웁니다. 1분이면 끝나요.
      </div>

      <form onSubmit={submit} noValidate>
        {QUESTIONS.map((q, i) => (
          <div className="card q-card" key={q.id}>
            <div className="q-text">
              {i + 1}. {q.text} <span className="req">*</span>
            </div>
            <div className="scale">
              {SCALE.map((label, k) => {
                const score = k + 1;
                const on = answers[q.id] === score;
                return (
                  <button
                    type="button"
                    key={score}
                    className={"scale-btn" + (on ? " on" : "")}
                    aria-pressed={on}
                    onClick={() => pick(q.id, score)}
                  >
                    <span className="scale-num">{score}</span>
                    <span className="scale-label">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <div className="card q-card">
          <div className="q-text">
            7. 연령대를 골라 주세요. <span className="req">*</span>
          </div>
          <div className="pills">
            {AGES.map((a) => (
              <button
                type="button"
                key={a}
                className={"pill" + (answers.age === a ? " on" : "")}
                aria-pressed={answers.age === a}
                onClick={() => pick("age", a)}
              >
                {a}
              </button>
            ))}
          </div>
        </div>

        <div className="card q-card">
          <div className="q-text">
            8. 교육에 얼마나 참여하셨나요? <span className="req">*</span>
          </div>
          <div className="pills">
            {ATTENDS.map((a) => (
              <button
                type="button"
                key={a}
                className={"pill" + (answers.attend === a ? " on" : "")}
                aria-pressed={answers.attend === a}
                onClick={() => pick("attend", a)}
              >
                {a}
              </button>
            ))}
          </div>
        </div>

        <div className="card q-card">
          <div className="q-text">9. 좋았던 점을 자유롭게 써 주세요.</div>
          <textarea
            className="textbox"
            rows={4}
            maxLength={200}
            value={good}
            onChange={(e) => setGood(e.target.value)}
          />
          <div className="hint">200자까지</div>
        </div>

        <div className="card q-card">
          <div className="q-text">10. 바라는 점이나 아쉬웠던 점을 써 주세요.</div>
          <textarea
            className="textbox"
            rows={4}
            maxLength={200}
            value={wish}
            onChange={(e) => setWish(e.target.value)}
          />
          <div className="hint">200자까지</div>
        </div>

        {error && <div className="error-msg">{error}</div>}

        <button type="submit" className="btn btn-big" disabled={sending}>
          {sending ? "보내는 중…" : "제출하기"}
        </button>
      </form>
    </div>
  );
}
