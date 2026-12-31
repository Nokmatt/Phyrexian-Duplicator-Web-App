import { useEffect, useState } from "react";
import { imageSize } from "../adapters/image-size.ts";
import { LOW_DPI, printDpi } from "../domain/resolution.ts";

/** Parmi ces images, celles sous le seuil de netteté. Une image non mesurée n'est pas signalée. */
export function useLowDpi(urls: string[]): ReadonlySet<string> {
  const [low, setLow] = useState<ReadonlySet<string>>(new Set());
  const wanted = [...new Set(urls)].sort().join("\n");
  useEffect(() => {
    let active = true;
    const list = wanted === "" ? [] : wanted.split("\n");
    Promise.allSettled(list.map(imageSize)).then((sizes) => {
      if (!active) return;
      setLow(
        new Set(
          list.filter((_, index) => {
            const size = sizes[index];
            return size?.status === "fulfilled" && printDpi(size.value) < LOW_DPI;
          }),
        ),
      );
    });
    return () => {
      active = false;
    };
  }, [wanted]);
  return low;
}
