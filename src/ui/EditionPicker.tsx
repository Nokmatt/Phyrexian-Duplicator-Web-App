import { useCallback, useEffect, useRef, useState } from "react";
import { listFrameSets } from "../adapters/frame-sets.ts";
import type { CardSet } from "../domain/card-set.ts";
import type { FrameSet } from "../domain/frame-era.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./IncubatorPage.module.css";
import { LoadingBar } from "./LoadingBar.tsx";
import { SetPicker } from "./SetPicker.tsx";

type Props = {
  /** Le code choisi, en minuscules. */
  value: string | null;
  /** Le premier choix : suivre la carte, ou le cadre d'aujourd'hui. */
  none: string;
  label: string;
  onChoose: (edition: FrameSet | null) => void;
};

/** Toutes les éditions, et le cadre que chacune portait. */
export function EditionPicker({ value, none, label, onChoose }: Props) {
  const t = useIncubatorTexts().editions;
  const [editions, setEditions] = useState<(FrameSet & CardSet)[] | null>(null);
  const [status, setStatus] = useState<"reading" | "failed" | null>(null);
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  /** Rien ne part tant que personne n'ouvre la liste : une carte à soi se dessine sans réseau. */
  const read = useCallback(async () => {
    setStatus("reading");
    try {
      const found = await listFrameSets();
      if (!isMounted.current) return;
      // L'année se cherche comme un numéro.
      setEditions(found.map((each) => ({ ...each, numbers: [each.releasedAt.slice(0, 4)] })));
      setStatus(null);
    } catch {
      if (isMounted.current) setStatus("failed");
    }
  }, []);
  // Une vraie carte reprise vient déjà du réseau : son édition s'écrit en toutes lettres.
  useEffect(() => {
    if (value) void read();
  }, [value, read]);

  const byCode = new Map((editions ?? []).map((each) => [each.code, each]));
  return (
    <SetPicker
      all={none}
      detail={(code) => {
        const edition = byCode.get(code);
        return edition ? t.detail(code, edition.releasedAt.slice(0, 4), t.eras[edition.era]) : code;
      }}
      label={label}
      onChoose={(code) => onChoose(byCode.get(code) ?? null)}
      onOpen={() => {
        if (!editions) void read();
      }}
      sets={editions ?? []}
      value={value?.toUpperCase() ?? ""}
      waiting={
        status === "reading" ? (
          <LoadingBar detail={t.loading} label={t.loading} />
        ) : (
          status && (
            <div className={styles.actions}>
              <p className={styles.hint}>{t.failed}</p>
              <button onClick={() => void read()} type="button">
                {t.retry}
              </button>
            </div>
          )
        )
      }
    />
  );
}
