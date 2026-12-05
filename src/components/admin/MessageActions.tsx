"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { deleteAllMessagesAction, deleteMessageAction, markAllMessagesReadAction, markMessageReadAction, restoreMessageAction, type MessageSnapshot } from "@/app/admin/(espace)/messages/actions";

import { ConfirmDialog, toast, UNDO_MS } from "./editing";
import RowMenu from "./RowMenu";

/** Ouvrir un message = le lire : `read_at` est posé une fois à l'arrivée sur sa lecture, puis la page se relit (liste, pastille du menu). */
export function ReadMarker({ id, unread }: { id: number; unread: boolean }) {
  const router = useRouter();
  const done = useRef<number | null>(null);
  useEffect(() => {
    if (!unread || done.current === id) return;
    done.current = id;
    void markMessageReadAction(id).then((r) => {
      if (r.ok) router.refresh();
    });
  }, [id, unread, router]);
  return null;
}

/**
 * « Supprimer » un message : directe, sans confirmation (décision A3). Le serveur supprime tout de suite et rend la ligne ;
 * « Annuler » (10 s) la réinsère à l'identique (même numéro, mêmes valeurs). Rien n'est en attente côté client :
 * quitter la page pendant les 10 s ne perd ni ne retient rien.
 */
export function DeleteMessage({ id, block }: { id: number; block?: boolean }) {
  const router = useRouter();
  const t = useTranslations("messages");
  const tc = useTranslations("common");
  const [busy, setBusy] = useState(false);

  const restore = (snapshot: MessageSnapshot) => {
    void restoreMessageAction(snapshot).then((r) => {
      if (r.ok) {
        router.refresh();
      } else {
        // Le message reste dans la mémoire de cette page : on propose de réessayer.
        toast(t("restoreFailed"), "error", { label: tc("retry"), run: () => restore(snapshot) }, UNDO_MS);
      }
    });
  };

  return (
    <button
      type="button"
      className={`tl-btn tl-btn--danger-quiet${block ? " tl-btn--block" : ""}`}
      disabled={busy}
      data-testid="message-delete"
      onClick={async () => {
        setBusy(true);
        const r = await deleteMessageAction(id);
        setBusy(false);
        if (!r.ok) return void toast(r.message, "error");
        const snapshot = r.data.snapshot;
        toast(t("deletedOne"), "success", snapshot ? { label: tc("cancel"), run: () => restore(snapshot) } : undefined, snapshot ? UNDO_MS : undefined);
        router.replace("/admin/messages");
        router.refresh();
      }}
    >
      <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h16" />
        <path d="M9 7V4h6v3" />
        <path d="M6 7l1 13h10l1-13" />
      </svg>
      {tc("delete")}
    </button>
  );
}

/** « Tout supprimer… » confirmé (jamais annulable) : le bouton qui l'ouvre et la fenêtre, avec le message d'échec dans la fenêtre. */
function useDeleteAll(count: number) {
  const router = useRouter();
  const t = useTranslations("messages");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = (
    <ConfirmDialog
      open={open}
      title={t("deleteAllTitle", { count })}
      confirmLabel={t("deleteAll")}
      danger
      busy={busy}
      onClose={() => setOpen(false)}
      onConfirm={async () => {
        setBusy(true);
        setFailed(false);
        const r = await deleteAllMessagesAction("tout");
        setBusy(false);
        if (r.ok) {
          setOpen(false);
          toast(t("deletedMany", { count: r.data.deleted }));
          router.replace("/admin/messages");
          router.refresh();
        } else setFailed(true);
      }}
    >
      <p>{t("irreversible")}</p>
      {failed && (
        <div className="tl-banner tl-banner--danger" role="alert">
          <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l10 18H2z" />
            <path d="M12 10v5M12 18h.01" />
          </svg>
          <div className="tl-banner__body">
            <b>{t("deleteFailed")}</b>
            <p>{t("deleteFailedText")}</p>
          </div>
        </div>
      )}
    </ConfirmDialog>
  );
  return {
    ask: () => {
      setFailed(false);
      setOpen(true);
    },
    dialog,
  };
}

/** Menu « … » de la liste : « Tout marquer comme lu » et « Tout supprimer… » (confirmé). */
export function MessagesMenu({ unread, total }: { unread: number; total: number }) {
  const router = useRouter();
  const t = useTranslations("messages");
  const all = useDeleteAll(total);
  return (
    <>
      <RowMenu
        label={t("menuLabel")}
        title={t("title")}
        testId="messages-menu"
        items={[
          {
            key: "read",
            label: t("markAllRead"),
            disabled: unread === 0,
            testId: "messages-mark-all",
            onSelect: () => {
              void markAllMessagesReadAction().then((r) => {
                if (r.ok) {
                  toast(t("markedAll"));
                  router.refresh();
                } else toast(r.message, "error");
              });
            },
          },
          { kind: "sep", key: "sep" },
          { key: "all", label: t("deleteAllMore"), danger: true, testId: "messages-delete-all", onSelect: all.ask },
        ]}
      />
      {all.dialog}
    </>
  );
}

/** Bandeau « Boîte pleine » : même « Tout supprimer… » que le menu. */
export function FullInbox({ total }: { total: number }) {
  const t = useTranslations("messages");
  const all = useDeleteAll(total);
  return (
    <>
      <div className="tl-banner tl-banner--danger" role="alert" data-testid="messages-full">
        <div className="tl-banner__body">
          <b>{t("fullTitle", { total })}</b>
          <p>{t("fullText")}</p>
        </div>
        <button type="button" className="tl-btn tl-btn--sm" onClick={all.ask}>
          {t("deleteAllMore")}
        </button>
      </div>
      {all.dialog}
    </>
  );
}
