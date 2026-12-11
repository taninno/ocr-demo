import type { DocType } from "./types";

export type SampleImage = {
  id: string;
  label: string;
  /** public/ 配下のパス */
  src: string;
  /** 選択時に自動で設定する文書タイプ */
  docType: DocType;
  note: string;
};

/** 動作確認用のサンプル画像（public/samples/） */
export const SAMPLE_IMAGES: SampleImage[] = [
  {
    id: "cash-book",
    label: "現金出納帳",
    src: "/samples/cash-book.jpg",
    docType: "table",
    note: "合成画像",
  },
  {
    id: "receipt",
    label: "レシート",
    src: "/samples/receipt.jpg",
    docType: "receipt",
    note: "合成画像",
  },
  {
    id: "vertical",
    label: "縦書きのお知らせ",
    src: "/samples/vertical.jpg",
    docType: "vertical",
    note: "合成画像",
  },
];
