"use client";


import { LocalizedContent } from "@/lib/app-preferences";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { ClassroomQuizAssignments } from "@/components/classroom-quiz-assignments";

type Classroom = {
  id: string;
  name: string;
  role: "teacher" | "student";
};

type ClassroomMember = {
  member_user_id: string;
  display_name: string | null;
  member_role: "teacher" | "student";
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isClassroom(value: unknown): value is { id: string; name: string } {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string"
  );
}

function isClassroomMember(value: unknown): value is ClassroomMember {
  return (
    isRecord(value) &&
    typeof value.member_user_id === "string" &&
    (value.display_name === null || typeof value.display_name === "string") &&
    (value.member_role === "teacher" || value.member_role === "student")
  );
}

export function ClassroomDetail({
  classroomId,
  userId,
}: {
  classroomId: string;
  userId: string;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [members, setMembers] = useState<ClassroomMember[]>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [membersLoading, setMembersLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState("");

  const loadClassroom = useCallback(async () => {
    const { data: membership, error: membershipError } = await supabase
      .from("classroom_members")
      .select("role")
      .eq("classroom_id", classroomId)
      .eq("user_id", userId)
      .maybeSingle();

    if (membershipError) {
      throw new Error("Informasi keanggotaan classroom tidak dapat dimuat.");
    }

    if (
      !isRecord(membership) ||
      (membership.role !== "teacher" && membership.role !== "student")
    ) {
      setClassroom(null);
      return;
    }

    const { data: classroomData, error: classroomError } = await supabase
      .from("classrooms")
      .select("id, name")
      .eq("id", classroomId)
      .maybeSingle();

    if (classroomError) {
      throw new Error("Detail classroom tidak dapat dimuat.");
    }

    if (!isClassroom(classroomData) || classroomData.id !== classroomId) {
      setClassroom(null);
      return;
    }

    setClassroom({ ...classroomData, role: membership.role });
  }, [classroomId, supabase, userId]);

  const loadMembers = useCallback(async () => {
    if (classroom?.role !== "teacher") return;
    setMembersLoading(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc(
        "list_classroom_members",
        { p_classroom_id: classroomId },
      );
      if (rpcError || !Array.isArray(data)) {
        throw new Error(rpcError?.message ?? "Daftar anggota tidak sesuai.");
      }

      const validMembers = data.filter(isClassroomMember);
      if (validMembers.length !== data.length) {
        throw new Error("Respons daftar anggota classroom tidak sesuai.");
      }
      setMembers(validMembers);
      setMembersLoaded(true);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Daftar anggota tidak dapat dimuat.",
      );
    } finally {
      setMembersLoading(false);
    }
  }, [classroom?.role, classroomId, supabase]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        await loadClassroom();
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Detail classroom tidak dapat dimuat.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialize();
    return () => {
      active = false;
    };
  }, [loadClassroom]);

  async function rotateInviteCode() {
    if (!classroom || classroom.role !== "teacher") return;
    if (
      !window.confirm(
        `Buat kode baru untuk "${classroom.name}"? Kode sebelumnya tidak akan berlaku lagi.`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError(null);
    setFeedback(null);
    setInviteCode(null);
    try {
      const { data, error: rpcError } = await supabase.rpc(
        "rotate_classroom_invite_code",
        { p_classroom_id: classroomId },
      );
      if (
        rpcError ||
        typeof data !== "string" ||
        !/^[0-9]{6}$/.test(data)
      ) {
        throw new Error(rpcError?.message ?? "Kode undangan baru tidak sesuai.");
      }
      setInviteCode(data);
      setFeedback("Kode baru aktif. Kode sebelumnya sudah tidak berlaku.");
    } catch (rotateError) {
      setError(
        rotateError instanceof Error
          ? rotateError.message
          : "Kode undangan baru belum dapat dibuat.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyInviteCode() {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopyFeedback("Kode berhasil disalin.");
    } catch {
      setCopyFeedback("Tidak dapat menyalin otomatis. Silakan salin kode.");
    }
  }

  if (loading) {
    return <LocalizedContent>{<p className="classroom-empty">Memuat detail classroom...</p>}</LocalizedContent>;
  }

  if (!classroom) {
    return (
      <LocalizedContent>{<div className="classroom-detail-state">
        <p className="classroom-empty">
          Classroom tidak ditemukan atau akunmu bukan anggota kelas ini.
        </p>
      </div>}</LocalizedContent>
    );
  }

  return (
    <LocalizedContent>{<div className="classroom-detail">
      <section className="classroom-detail-heading">
        <div>
          <span
            className={`classroom-role classroom-role-${classroom.role}`}
          >
            {classroom.role === "teacher" ? "GURU" : "MURID"}
          </span>
          <h2>{classroom.name}</h2>
          <p>
            {classroom.role === "teacher"
              ? "Kelola anggota dan quiz untuk kelas ini."
              : "Lihat quiz yang ditugaskan guru dan progres pengerjaanmu."}
          </p>
        </div>
        {classroom.role === "teacher" && (
          <button
            className="classroom-submit classroom-submit-primary"
            disabled={busy}
            onClick={() => void rotateInviteCode()}
            type="button"
          >
            Buat kode undangan baru
          </button>
        )}
      </section>

      {error && (
        <p
          className="classroom-feedback classroom-feedback-error"
          role="alert"
        >
          {error}
        </p>
      )}
      {feedback && (
        <p
          className="classroom-feedback classroom-feedback-success"
          role="status"
        >
          {feedback}
        </p>
      )}
      {inviteCode && (
        <section
          aria-label="Kode undangan terbaru"
          className="classroom-invite-result"
        >
          <div>
            <p className="classroom-panel-label">SIMPAN KODE INI</p>
            <p className="classroom-invite-code">{inviteCode}</p>
            <p className="classroom-invite-note">
              Kode lengkap hanya ditampilkan saat dibuat. Bagikan kode ini
              kepada murid yang perlu bergabung.
            </p>
          </div>
          <div className="classroom-copy-wrap">
            <button
              className="classroom-submit classroom-submit-primary"
              onClick={() => void copyInviteCode()}
              type="button"
            >
              Salin kode
            </button>
            <span aria-live="polite">{copyFeedback}</span>
          </div>
        </section>
      )}

      {classroom.role === "teacher" && (
        <section
          aria-labelledby="classroom-members-title"
          className="classroom-detail-panel"
        >
          <div className="classroom-list-heading">
            <div>
              <p className="classroom-panel-label">PESERTA KELAS</p>
              <h3 id="classroom-members-title">Anggota classroom</h3>
            </div>
            <button
              className="classroom-refresh"
              disabled={membersLoading}
              onClick={() => void loadMembers()}
              type="button"
            >
              {membersLoading
                ? "Memuat..."
                : membersLoaded
                  ? "Muat ulang"
                  : "Muat daftar anggota"}
            </button>
          </div>
          {!membersLoaded && !membersLoading ? (
            <p className="classroom-empty">
              Muat daftar untuk melihat anggota classroom.
            </p>
          ) : membersLoading && members.length === 0 ? (
            <p className="classroom-empty">Memuat daftar anggota...</p>
          ) : membersLoaded && members.length === 0 ? (
            <p className="classroom-empty">
              Belum ada anggota lain di classroom ini.
            </p>
          ) : members.length > 0 ? (
            <ul className="classroom-member-list">
              {members.map((member) => (
                <li key={member.member_user_id}>
                  <span>
                    {member.display_name?.trim() ||
                      `Pengguna ${member.member_user_id.slice(0, 8)}`}
                  </span>
                  <span className="classroom-member-role">
                    {member.member_role === "teacher" ? "Guru" : "Murid"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      )}

      <section
        aria-label="Quiz Classroom"
        className="classroom-detail-panel"
        id="classroom-quizzes"
      >
        <ClassroomQuizAssignments
          classroomId={classroom.id}
          role={classroom.role}
        />
      </section>
    </div>}</LocalizedContent>
  );
}
