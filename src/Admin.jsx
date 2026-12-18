import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import {
  addDoc,
  collection,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { auth, db } from "./firebase.js";
import { QUESTIONS, AGES } from "./questions.js";

/* ---------- 작은 도구들 ---------- */

const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const r1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const safeName = (s) => String(s).replace(/[\\/:*?"<>|]/g, "").trim();

function todayKorean() {
  const d = new Date();
  return d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일";
}

function formatDateTime(ts) {
  if (!ts || !ts.toDate) return "";
  const d = ts.toDate();
  const p = (n) => String(n).padStart(2, "0");
  return (
    d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes())
  );
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch (e2) {
        // 복사가 막히면 어쩔 수 없어요.
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }
  return [copied, copy];
}

function computeStats(rs) {
  const n = rs.length;
  const perQ = QUESTIONS.map((q) => {
    const vals = rs.map((r) => r[q.id]);
    return {
      id: q.id,
      text: q.text,
      short: q.short,
      avg: avg(vals),
      high: pct(vals.filter((v) => v >= 4).length, n),
      dist: [1, 2, 3, 4, 5].map((s) => vals.filter((v) => v === s).length),
    };
  });
  const overall = avg(perQ.map((p) => p.avg));
  const byAge = AGES.map((a) => {
    const g = rs.filter((r) => r.age === a);
    const vals = g.flatMap((r) => QUESTIONS.map((q) => r[q.id]));
    return { age: a, n: g.length, avg: avg(vals) };
  }).filter((x) => x.n > 0);
  return { n, perQ, overall, byAge };
}

function csvCell(v) {
  let s = v === undefined || v === null ? "" : String(v);
  // 엑셀이 수식으로 읽지 않게 막아요.
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

function downloadCsv(cohort, rs) {
  const head = ["응답일시", ...QUESTIONS.map((q) => q.short), "연령대", "참여 정도", "좋았던 점", "바라는 점"];
  const rows = rs.map((r) => [
    formatDateTime(r.createdAt),
    ...QUESTIONS.map((q) => r[q.id]),
    r.age,
    r.attend,
    r.good,
    r.wish,
  ]);
  const text = [head, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" });
  downloadBlob(blob, safeName(cohort.course) + "_" + safeName(cohort.round) + "_응답.csv");
}

/* ---------- 세로 막대그래프 ---------- */

function VBar({ items, max, h = 170 }) {
  const top = max > 0 ? max : 1;
  return (
    <div className="vbar">
      {items.map((it, i) => (
        <div className="vcol" key={i}>
          <div className="vtrack" style={{ height: h }}>
            <div className="vval">{it.text}</div>
            <div
              className="vfill"
              style={{ height: Math.max((it.value / top) * (h - 28), it.value > 0 ? 3 : 0) }}
            />
          </div>
          <div className="vlab">{it.label}</div>
        </div>
      ))}
    </div>
  );
}

/* ---------- 로그인 ---------- */

function Login() {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pw);
    } catch (e2) {
      setErr("이메일이나 비밀번호를 다시 확인해 주세요.");
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <h1 className="login-title">만족도 조사 관리</h1>
        <p className="login-sub">담당자만 들어올 수 있어요.</p>
        <div className="field">
          <label htmlFor="login-email">담당자 이메일</label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="login-pw">비밀번호</label>
          <input
            id="login-pw"
            type="password"
            autoComplete="current-password"
            required
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </div>
        {err && <div className="error-msg">{err}</div>}
        <button type="submit" className="btn btn-big" disabled={busy}>
          로그인
        </button>
      </form>
    </div>
  );
}

/* ---------- 새 회차 만들기 ---------- */

function CohortForm({ onSave, onCancel }) {
  const [org, setOrg] = useState("");
  const [course, setCourse] = useState("정리수납 교육");
  const [round, setRound] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [capacity, setCapacity] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await onSave({
        org: org.trim(),
        course: course.trim(),
        round: round.trim(),
        start,
        end,
        capacity: Number(capacity) > 0 ? Math.floor(Number(capacity)) : 0,
      });
    } catch (e2) {
      setErr("저장하지 못했어요. 담당자 이메일로 로그인했는지 확인해 주세요.");
      setBusy(false);
    }
  }

  return (
    <form className="card form-card" onSubmit={submit}>
      <div className="field">
        <label htmlFor="f-org">기관 이름</label>
        <input id="f-org" placeholder="예: 행복나눔복지관" value={org} onChange={(e) => setOrg(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="f-course">
          과정명 <span className="req">*</span>
        </label>
        <input id="f-course" required value={course} onChange={(e) => setCourse(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="f-round">
          회차 <span className="req">*</span>
        </label>
        <input
          id="f-round"
          required
          placeholder="예: 2026년 3기"
          value={round}
          onChange={(e) => setRound(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="f-start">
          시작일 <span className="req">*</span>
        </label>
        <input id="f-start" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="f-end">
          종료일 <span className="req">*</span>
        </label>
        <input id="f-end" type="date" required value={end} onChange={(e) => setEnd(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="f-cap">정원(명)</label>
        <input
          id="f-cap"
          type="number"
          min="0"
          inputMode="numeric"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
        />
        <div className="hint">응답률 계산에 써요</div>
      </div>
      {err && <div className="error-msg">{err}</div>}
      <div className="btn-row">
        <button type="submit" className="btn" disabled={busy}>
          저장
        </button>
        <button type="button" className="btn btn-light" onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  );
}

/* ---------- ① 링크·QR·카톡 ---------- */

function LinkTab({ cohort, count, rate }) {
  const link = window.location.origin + "/?c=" + cohort.id;
  const org = cohort.org && cohort.org.trim() ? cohort.org : "우리 기관";
  const kakao =
    "[" + org + "] " + cohort.course + " 만족도 조사\n\n" +
    cohort.round + " 교육에 함께해 주셔서 감사합니다.\n" +
    "더 좋은 교육을 위해 1분만 의견을 들려주세요.\n" +
    "(이름·전화번호는 묻지 않아요)\n\n" +
    "👉 " + link;

  const [copiedLink, copyLink] = useCopy();
  const [copiedKakao, copyKakao] = useCopy();
  const [qr, setQr] = useState("");

  useEffect(() => {
    let off = false;
    QRCode.toDataURL(link, { width: 360, margin: 2, errorCorrectionLevel: "M" })
      .then((url) => {
        if (!off) setQr(url);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [link]);

  function downloadQr() {
    if (!qr) return;
    const a = document.createElement("a");
    a.href = qr;
    a.download = "QR_" + safeName(cohort.course) + "_" + safeName(cohort.round) + ".png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="two-col">
      <div className="stack">
        <div className="card pad">
          <h3 className="card-title">설문 링크</h3>
          <div className="link-box">{link}</div>
          <button type="button" className="btn" onClick={() => copyLink(link)}>
            {copiedLink ? "복사했어요 ✔" : "링크 복사"}
          </button>
        </div>
        <div className="card pad">
          <h3 className="card-title">카톡으로 보낼 문구</h3>
          <pre className="kakao">{kakao}</pre>
          <button type="button" className="btn" onClick={() => copyKakao(kakao)}>
            {copiedKakao ? "복사했어요 ✔" : "카톡 문구 복사"}
          </button>
        </div>
      </div>
      <div className="card pad qr-card">
        <h3 className="card-title">QR코드 (교육장에 붙이기)</h3>
        {qr ? <img className="qr-img" src={qr} alt="QR코드" /> : <div className="qr-img" />}
        <button type="button" className="btn" onClick={downloadQr}>
          QR 그림 내려받기
        </button>
        <p className="qr-count">
          지금까지 응답 {count}명 · 응답률 {rate === null ? "-" : rate + "%"}
        </p>
      </div>
    </div>
  );
}

/* ---------- ② 통계 ---------- */

function StatsTab({ cohort, responses, stats, rate }) {
  const q1 = stats.perQ[0];
  return (
    <div>
      <div className="num-cards">
        <div className="card num-card">
          <div className="num-label">응답 수</div>
          <div className="num-value">{stats.n}명</div>
        </div>
        <div className="card num-card">
          <div className="num-label">응답률</div>
          <div className="num-value">{rate === null ? "-" : rate + "%"}</div>
        </div>
        <div className="card num-card">
          <div className="num-label">전체 만족도 평균</div>
          <div className="num-value">{r1(stats.overall)}점</div>
          <div className="num-sub">5점 만점</div>
        </div>
        <div className="card num-card">
          <div className="num-label">교육 내용 만족(4~5점)</div>
          <div className="num-value">{q1.high}%</div>
        </div>
      </div>

      <div className="card pad">
        <h3 className="card-title">문항별 평균 (5점 만점)</h3>
        <VBar
          max={5}
          items={stats.perQ.map((p) => ({ label: p.short, value: p.avg, text: r1(p.avg) }))}
        />
      </div>

      <div className="mini-grid">
        {stats.perQ.map((p) => {
          const maxCount = Math.max(1, ...p.dist);
          return (
            <div className="card pad" key={p.id}>
              <h3 className="card-title">
                {p.short} 평균 {r1(p.avg)}
              </h3>
              <VBar
                h={120}
                max={maxCount}
                items={p.dist.map((c, i) => ({ label: i + 1 + "점", value: c, text: c + "명" }))}
              />
            </div>
          );
        })}
      </div>

      <div className="card pad">
        <h3 className="card-title">연령대별 평균</h3>
        <VBar
          max={5}
          items={stats.byAge.map((a) => ({
            label: a.age + " (" + a.n + "명)",
            value: a.avg,
            text: r1(a.avg),
          }))}
        />
      </div>

      <button type="button" className="btn" onClick={() => downloadCsv(cohort, responses)}>
        엑셀(CSV) 내려받기
      </button>
    </div>
  );
}

/* ---------- ③ 주관식 ---------- */

function TextTab({ responses }) {
  const goods = responses.map((r) => (r.good || "").trim()).filter(Boolean);
  const wishes = responses.map((r) => (r.wish || "").trim()).filter(Boolean);
  return (
    <div className="two-col">
      <div className="card pad">
        <h3 className="card-title">좋았던 점</h3>
        <ul className="text-list">
          {goods.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      </div>
      <div className="card pad">
        <h3 className="card-title">바라는 점</h3>
        <ul className="text-list">
          {wishes.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ---------- ④ 결과보고서 ---------- */

function ReportTab({ cohort, responses, stats, rate, mine, setMine, plan, setPlan }) {
  const goods = responses.map((r) => (r.good || "").trim()).filter(Boolean).slice(0, 4);
  const wishes = responses.map((r) => (r.wish || "").trim()).filter(Boolean).slice(0, 4);
  const org = cohort.org && cohort.org.trim() ? cohort.org : "-";
  const cap = Number(cohort.capacity) || 0;
  const countText =
    cap > 0 ? stats.n + "명 (정원 " + cap + "명 · 응답률 " + rate + "%)" : stats.n + "명";

  return (
    <div>
      <div className="card pad report-guide">
        <span>
          아래 두 칸에 의견을 쓰고 인쇄를 누른 뒤, 프린터를 PDF로 저장으로 고르면 보고서 파일이
          만들어져요.
        </span>
        <button type="button" className="btn" onClick={() => window.print()}>
          인쇄 / PDF 저장
        </button>
      </div>

      <div className="paper-wrap">
        <div className="paper">
          <h1 className="rep-title">{cohort.course} 만족도 조사 결과보고</h1>

          <table className="rep-info">
            <tbody>
              <tr>
                <th>사업명</th>
                <td>
                  {cohort.course} ({cohort.round})
                </td>
              </tr>
              <tr>
                <th>기관</th>
                <td>{org}</td>
              </tr>
              <tr>
                <th>교육 기간</th>
                <td>
                  {cohort.start} ~ {cohort.end}
                </td>
              </tr>
              <tr>
                <th>조사 방법</th>
                <td>온라인 설문(카카오톡 링크), 익명</td>
              </tr>
              <tr>
                <th>응답 수</th>
                <td>{countText}</td>
              </tr>
              <tr>
                <th>전체 만족도</th>
                <td>{r1(stats.overall)}점 / 5점</td>
              </tr>
            </tbody>
          </table>

          <h2 className="rep-h">1. 문항별 결과</h2>
          <div className="rep-grid">
            <table className="rep-table">
              <thead>
                <tr>
                  <th>문항</th>
                  <th>평균</th>
                  <th>4~5점 비율</th>
                </tr>
              </thead>
              <tbody>
                {stats.perQ.map((p) => (
                  <tr key={p.id}>
                    <td>{p.text}</td>
                    <td className="c">{r1(p.avg)}</td>
                    <td className="c">{p.high}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="rep-chart">
              <VBar
                h={110}
                max={5}
                items={stats.perQ.map((p) => ({ label: p.short, value: p.avg, text: r1(p.avg) }))}
              />
            </div>
          </div>

          <h2 className="rep-h">2. 이용자 의견</h2>
          <div className="rep-opinions">
            <div className="rep-box">
              <div className="rep-box-title">좋았던 점</div>
              <ul>
                {goods.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>
            <div className="rep-box">
              <div className="rep-box-title">바라는 점</div>
              <ul>
                {wishes.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>
          </div>

          <h2 className="rep-h">3. 담당자 의견</h2>
          <textarea
            className="rep-text"
            placeholder="결과를 보고 느낀 점을 써 주세요."
            value={mine}
            onChange={(e) => setMine(e.target.value)}
          />

          <h2 className="rep-h">4. 개선 계획</h2>
          <textarea
            className="rep-text"
            placeholder="다음 회차에 바꿀 점을 써 주세요."
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
          />

          <div className="rep-foot">작성일 {todayKorean()} · 담당자 ____________ (인)</div>
        </div>
      </div>
    </div>
  );
}

/* ---------- 회차 하나의 화면 ---------- */

function CohortDetail({ cohort }) {
  const [tab, setTab] = useState(1);
  const [responses, setResponses] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const [mine, setMine] = useState("");
  const [plan, setPlan] = useState("");

  useEffect(() => {
    let off = false;
    async function load() {
      try {
        const snap = await getDocs(
          query(collection(db, "responses"), where("cohortId", "==", cohort.id))
        );
        if (off) return;
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => {
          const ta = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
          const tb = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
          return tb - ta;
        });
        setResponses(list);
        setLoadErr(false);
        setLoaded(true);
      } catch (e) {
        if (off) return;
        setLoadErr(true);
        setLoaded(true);
      }
    }
    load();
    return () => {
      off = true;
    };
  }, [cohort.id, tab]);

  const stats = computeStats(responses);
  const cap = Number(cohort.capacity) || 0;
  const rate = cap > 0 ? pct(stats.n, cap) : null;
  const tabs = ["① 링크·QR·카톡", "② 통계", "③ 주관식", "④ 결과보고서"];

  let body = null;
  if (loadErr) {
    body = (
      <div className="card pad empty-msg">
        자료를 불러오지 못했어요. 담당자 이메일로 로그인했는지 확인해 주세요.
      </div>
    );
  } else if (tab === 1) {
    body = <LinkTab cohort={cohort} count={stats.n} rate={rate} />;
  } else if (loaded && stats.n === 0) {
    body = (
      <div className="card pad empty-msg">
        아직 응답이 없어요. ① 탭에서 링크를 카톡으로 보내 보세요.
      </div>
    );
  } else if (loaded && tab === 2) {
    body = <StatsTab cohort={cohort} responses={responses} stats={stats} rate={rate} />;
  } else if (loaded && tab === 3) {
    body = <TextTab responses={responses} />;
  } else if (loaded && tab === 4) {
    body = (
      <ReportTab
        cohort={cohort}
        responses={responses}
        stats={stats}
        rate={rate}
        mine={mine}
        setMine={setMine}
        plan={plan}
        setPlan={setPlan}
      />
    );
  }

  return (
    <div>
      <div className="cohort-head">
        <h2>
          {cohort.course} {cohort.round} · {cohort.start} ~ {cohort.end}
        </h2>
      </div>
      <div className="tabs">
        {tabs.map((t, i) => (
          <button
            type="button"
            key={t}
            className={"tab" + (tab === i + 1 ? " on" : "")}
            onClick={() => setTab(i + 1)}
          >
            {t}
          </button>
        ))}
      </div>
      {body}
    </div>
  );
}

/* ---------- 로그인 뒤 전체 화면 ---------- */

function Dashboard({ user }) {
  const [cohorts, setCohorts] = useState([]);
  const [selId, setSelId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [listErr, setListErr] = useState(false);

  async function loadCohorts(selectId) {
    try {
      const snap = await getDocs(query(collection(db, "cohorts"), orderBy("createdAt", "desc")));
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setCohorts(list);
      setListErr(false);
      setSelId((prev) => selectId || prev || (list[0] ? list[0].id : null));
    } catch (e) {
      setListErr(true);
    }
  }

  useEffect(() => {
    loadCohorts();
  }, []);

  async function createCohort(data) {
    const ref = await addDoc(collection(db, "cohorts"), { ...data, createdAt: serverTimestamp() });
    await loadCohorts(ref.id);
    setCreating(false);
  }

  const selected = cohorts.find((c) => c.id === selId) || null;

  return (
    <div className="admin">
      <div className="topbar">
        <div className="topbar-title">정리수납 만족도 조사 관리</div>
        <div className="topbar-right">
          <span className="topbar-email">{user.email}</span>
          <button type="button" className="btn btn-white" onClick={() => signOut(auth)}>
            로그아웃
          </button>
        </div>
      </div>

      <div className="admin-body">
        <div className="sidebar">
          <button type="button" className="btn btn-block" onClick={() => setCreating(true)}>
            + 새 회차 만들기
          </button>
          {creating && <CohortForm onSave={createCohort} onCancel={() => setCreating(false)} />}
          {listErr && (
            <div className="error-msg">
              자료를 불러오지 못했어요. 담당자 이메일로 로그인했는지 확인해 주세요.
            </div>
          )}
          {cohorts.map((c) => (
            <button
              type="button"
              key={c.id}
              className={"cohort-card" + (c.id === selId ? " on" : "")}
              onClick={() => {
                setSelId(c.id);
                setCreating(false);
              }}
            >
              <div className="cohort-course">{c.course}</div>
              <div className="cohort-meta">
                {c.round} · {c.start}
              </div>
            </button>
          ))}
        </div>

        <div className="admin-main">
          {selected && <CohortDetail key={selected.id} cohort={selected} />}
        </div>
      </div>
    </div>
  );
}

/* ---------- 관리 화면 입구 ---------- */

export default function Admin() {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    const off = onAuthStateChanged(auth, (u) => setUser(u || null));
    return off;
  }, []);

  if (user === undefined) return null;
  if (!user) return <Login />;
  return <Dashboard user={user} />;
}
