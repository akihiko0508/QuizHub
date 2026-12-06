"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import { FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Classroom = {
  id: string;
  name: string;
  role: "teacher" | "student";
};

type Feedback = {
  kind: "success" | "error";
  text: string;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INVITE_CODE_PATTERN = /^[0-9]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMembership(value: unknown): value is {
  classroom_id: string;
  role: "teacher" | "student";
} {
  return (
    isRecord(value) &&
    typeof value.classroom_id === "string" &&
    UUID_PATTERN.test(value.classroom_id) &&
    (value.role === "teacher" || value.role === "student")
  );
}

function isClassroom(value: unknown): value is { id: string; name: string } {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    UUID_PATTERN.test(value.id) &&
    typeof value.name === "string"
  );
}

function isCreateResult(
  value: unknown,
): value is { classroom_id: string; invite_code: string } {
  return (
    isRecord(value) &&
    typeof value.classroom_id === "string" &&
    UUID_PATTERN.test(value.classroom_id) &&
    typeof value.invite_code === "string" &&
    INVITE_CODE_PATTERN.test(value.invite_code)
  );
}

function isJoinResponse(value: unknown): value is {
  success: true;
  classroomId: string;
  classroomName: string;
  joined: boolean;
  alreadyMember: boolean;
} {
  return (
    isRecord(value) &&
    value.success === true &&
    typeof value.classroomId === "string" &&
    UUID_PATTERN.test(value.classroomId) &&
    typeof value.classroomName === "string" &&
    value.classroomName.trim().length > 0 &&
    typeof value.joined === "boolean" &&
    typeof value.alreadyMember === "boolean" &&
    value.joined !== value.alreadyMember
  );
}

function getJoinErrorMessage(error: unknown): string {
  if (error instanceof FunctionsHttpError) {
    const response = error.context;
    if (response instanceof Response) {
      if (response.status === 400) {
        return "Kode undangan tidak valid atau kelas tidak tersedia.";
      }
      if (response.status === 401) {
        return "Sesi login sudah berakhir. Silakan login kembali.";
      }
      if (response.status === 429) {
        return "Terlalu banyak percobaan. Coba lagi nanti.";
      }
      if (response.status === 503 || response.status === 504) {
        return "Layanan join sedang tidak tersedia. Coba lagi nanti.";
      }
    }
  }

  return "Join kelas belum dapat diproses. Pastikan fungsi join sudah tersedia di staging.";
}

async function loadClassrooms(
  supabase: SupabaseClient,
  userId: string,
): Promise<Classroom[]> {
  const { data: membershipData, error: membershipError } = await supabase
    .from("classroom_members")
    .select("classroom_id, role")
    .eq("user_id", userId)
    .order("classroom_id");

  if (membershipError) {
    throw new Error("Daftar classroom tidak dapat dimuat.");
  }

  const memberships = (membershipData ?? []).filter(isMembership);
  if (memberships.length === 0) {
    return [];
  }

  const classroomIds = [...new Set(memberships.map((item) => item.classroom_id))];
  const { data: classroomData, error: classroomError } = await supabase
    .from("classrooms")
    .select("id, name")
    .in("id", classroomIds);

  if (classroomError) {
    throw new Error("Daftar classroom tidak dapat dimuat.");
  }

  const classrooms = new Map(
    (classroomData ?? [])
      .filter(isClassroom)
      .map((classroom) => [classroom.id, classroom]),
  );

  return memberships.flatMap((membership) => {
    const classroom = classrooms.get(membership.classroom_id);
    return classroom
      ? [{ ...classroom, role: membership.role }]
      : [];
  });
}

export function ClassroomWorkspace({ userId }: { userId: string }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [classroomName, setClassroomName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [latestInvite, setLatestInvite] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");

  const refreshClassrooms = useCallback(async () => {
    setLoading(true);
    try {
      const nextClassrooms = await loadClassrooms(supabase, userId);
      setClassrooms(nextClassrooms);
    } finally {
      setLoading(false);
    }
  }, [supabase, userId]);

  useEffect(() => {
    let active = true;

    async function initializeClassrooms() {
      try {
        const nextClassrooms = await loadClassrooms(supabase, userId);
        if (active) {
          setClassrooms(nextClassrooms);
        }
      } catch {
        if (active) {
          setFeedback({
            kind: "error",
            text: "Daftar classroom tidak dapat dimuat. Coba muat ulang.",
          });
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void initializeClassrooms();
    return () => {
      active = false;
    };
  }, [supabase, userId]);

  async function handleCreateClassroom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    setLatestInvite(null);
    setCopyFeedback("");

    try {
      const { data, error } = await supabase.rpc("create_classroom", {
        p_name: classroomName.trim(),
        p_description: "",
      });

      if (error) {
        throw new Error("Classroom belum dapat dibuat. Coba lagi nanti.");
      }

      const result =
        Array.isArray(data) && data.length === 1 ? data[0] : undefined;
      if (!isCreateResult(result)) {
        throw new Error("Respons pembuatan classroom tidak sesuai.");
      }

      setLatestInvite(result.invite_code);
      setClassroomName("");
      setFeedback({
        kind: "success",
        text: "Classroom berhasil dibuat. Simpan kode undangan ini.",
      });
      try {
        await refreshClassrooms();
      } catch {
        setFeedback({
          kind: "success",
          text: "Classroom berhasil dibuat. Kode tersimpan di atas; muat ulang untuk memperbarui daftar.",
        });
      }
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Classroom belum dapat dibuat. Coba lagi nanti.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinClassroom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    try {
      const { data, error } = await supabase.functions.invoke(
        "join-classroom",
        { body: { inviteCode } },
      );

      if (error) {
        throw new Error(getJoinErrorMessage(error));
      }

      if (!isJoinResponse(data)) {
        throw new Error("Respons join classroom tidak sesuai.");
      }

      setInviteCode("");
      setFeedback({
        kind: "success",
        text: data.joined
          ? `Berhasil bergabung ke ${data.classroomName}.`
          : `Kamu sudah menjadi anggota ${data.classroomName}.`,
      });
      try {
        await refreshClassrooms();
      } catch {
        setFeedback({
          kind: "success",
          text: "Join berhasil, tetapi daftar classroom belum dapat diperbarui. Coba muat ulang.",
        });
      }
    } catch (error) {
      setFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Join classroom belum dapat diproses.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyCode() {
    if (!latestInvite) return;

    try {
      await navigator.clipboard.writeText(latestInvite);
      setCopyFeedback("Kode berhasil disalin.");
    } catch {
      setCopyFeedback("Tidak dapat menyalin otomatis. Silakan salin kode.");
    }
  }

  return (
    <LocalizedContent>{<div className="classroom-workspace">
      <div className="classroom-actions">
        <section
          aria-labelledby="create-classroom-title"
          className="classroom-panel"
        >
          <p className="classroom-panel-label">UNTUK GURU</p>
          <h2 id="create-classroom-title">Buat classroom</h2>
          <p className="classroom-panel-description">
            Mulai ruang belajar baru dan bagikan kode enam digit ke murid.
          </p>
          <form className="classroom-form" onSubmit={handleCreateClassroom}>
            <label htmlFor="classroom-name">Nama classroom</label>
            <input
              autoComplete="off"
              id="classroom-name"
              maxLength={100}
              minLength={2}
              onChange={(event) => setClassroomName(event.target.value)}
              placeholder="Contoh: Matematika Kelas 7"
              required
              value={classroomName}
            />
            <button
              className="classroom-submit classroom-submit-primary"
              disabled={busy || classroomName.trim().length < 2}
              type="submit"
            >
              {busy ? "Memproses..." : "Buat classroom"}
            </button>
          </form>
        </section>

        <section
          aria-labelledby="join-classroom-title"
          className="classroom-panel classroom-panel-purple"
        >
          <p className="classroom-panel-label">UNTUK MURID</p>
          <h2 id="join-classroom-title">Gabung classroom</h2>
          <p className="classroom-panel-description">
            Masukkan kode enam digit yang dibagikan oleh guru.
          </p>
          <form className="classroom-form" onSubmit={handleJoinClassroom}>
            <label htmlFor="invite-code">Kode undangan</label>
            <input
              autoComplete="one-time-code"
              id="invite-code"
              inputMode="numeric"
              maxLength={6}
              onChange={(event) =>
                setInviteCode(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
              pattern="[0-9]{6}"
              placeholder="000000"
              required
              value={inviteCode}
            />
            <button
              className="classroom-submit classroom-submit-light"
              disabled={busy || !INVITE_CODE_PATTERN.test(inviteCode)}
              type="submit"
            >
              {busy ? "Memproses..." : "Gabung kelas"}
            </button>
          </form>
        </section>
      </div>

      {feedback && (
        <p
          aria-live="polite"
          className={`classroom-feedback classroom-feedback-${feedback.kind}`}
          role={feedback.kind === "error" ? "alert" : "status"}
        >
          {feedback.text}
        </p>
      )}

      {latestInvite && (
        <section
          aria-label="Kode undangan terbaru"
          className="classroom-invite-result"
        >
          <div>
            <p className="classroom-panel-label">SIMPAN KODE INI</p>
            <p className="classroom-invite-code" aria-label={`Kode ${latestInvite}`}>
              {latestInvite}
            </p>
            <p className="classroom-invite-note">
              Kode lengkap hanya ditampilkan saat dibuat. Jika hilang, buat
              kode baru dari classroom; kode lama akan berhenti berlaku.
            </p>
          </div>
          <div className="classroom-copy-wrap">
            <button
              className="classroom-submit classroom-submit-primary"
              onClick={handleCopyCode}
              type="button"
            >
              Salin kode
            </button>
            <span aria-live="polite">{copyFeedback}</span>
          </div>
        </section>
      )}

      <section aria-labelledby="classroom-list-title" className="classroom-list">
        <div className="classroom-list-heading">
          <div>
            <p className="classroom-panel-label">RUANG BELAJARMU</p>
            <h2 id="classroom-list-title">Classroom saya</h2>
          </div>
          <button
            className="classroom-refresh"
            disabled={loading}
            onClick={() =>
              void refreshClassrooms().catch(() =>
                setFeedback({
                  kind: "error",
                  text: "Daftar classroom tidak dapat dimuat. Coba lagi.",
                }),
              )
            }
            type="button"
          >
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>

        {loading ? (
          <p className="classroom-empty">Memuat classroom...</p>
        ) : classrooms.length === 0 ? (
          <p className="classroom-empty">
            Belum ada classroom. Buat classroom atau masukkan kode undangan
            untuk bergabung.
          </p>
        ) : (
          <div className="classroom-cards">
            {classrooms.map((classroom) => (
              <article
                className="classroom-card"
                id={`classroom-${classroom.id}`}
                key={classroom.id}
              >
                <div className="classroom-card-main">
                  <span
                    className={`classroom-role classroom-role-${classroom.role}`}
                  >
                    {classroom.role === "teacher" ? "GURU" : "MURID"}
                  </span>
                  <h3>{classroom.name}</h3>
                </div>
                <Link
                  className="classroom-open-link"
                  href={`/dashboard/classroom/${encodeURIComponent(classroom.id)}`}
                >
                  Buka classroom <span aria-hidden="true">→</span>
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>}</LocalizedContent>
  );
}
