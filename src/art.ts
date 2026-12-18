export const looks = [
  [
    "water",
    "투명 수채화",
    "한지에 스며드는 맑은 물감과 부드러운 번짐, 분홍빛 꽃과 청록의 산등성이",
    "fceada f9c7b4 91babc 486d77 244559 f49086",
  ],
  [
    "ink",
    "수묵 담채",
    "먹의 농담과 마른 붓의 갈필, 운무와 화선지의 여백, 소량의 주홍색",
    "fcf8e9 e1e3dc b9c2bc 758788 28393b be4937",
  ],
  [
    "oil",
    "인상파 유화",
    "짧고 두꺼운 붓질로 햇빛과 그림자를 여러 색으로 분할해 표현",
    "a5d4ed ffd995 a1af88 477f65 1e4852 f7b858",
  ],
  [
    "film",
    "아날로그 필름",
    "35mm 실사 사진, 옅은 필름 입자와 황혼 역광, 깊은 그림자",
    "637887 e8b997 b28b75 545957 202e35 f8e0a0",
  ],
  [
    "book",
    "그림책 삽화",
    "색연필의 결, 둥근 윤곽과 따뜻한 파스텔 색조의 어린이 그림책",
    "9ad6df fff1c8 b3d18c 608d59 305161 f4734d",
  ],
  [
    "paper",
    "종이 콜라주",
    "서로 겹친 색종이의 절단면과 얕은 그림자로 깊이를 표현",
    "ffebce f5c29a de8e75 995375 3c3457 ffda66",
  ],
  [
    "wood",
    "목판화",
    "조각칼이 지나간 힘찬 사선과 평평한 색면, 먹색의 선명한 윤곽",
    "eeddbb eeddbb b09775 496677 1e3340 cd432e",
  ],
  [
    "pastel",
    "오일 파스텔",
    "두툼하고 부드러운 분필 결, 라벤더와 장밋빛 노을의 그라데이션",
    "b5adec fbd3c8 c59bc7 836fa5 494873 ff9b8b",
  ],
  [
    "cel",
    "셀 애니메이션",
    "선명한 선화와 두 단계 명암, 푸른 하늘과 맑은 구름의 배경 미술",
    "55ade3 d4f5ff 80c4ca 29848d 174674 fbd668",
  ],
  [
    "night",
    "판타지 회화",
    "남색과 보랏빛 심도, 은은한 발광과 작은 빛 입자를 살린 디지털 회화",
    "172456 815baf 634e94 383775 141c43 ffe9a8",
  ],
  [
    "mono",
    "흑백 드로잉",
    "연필 해칭, 섬세한 명암 단계와 종이의 흰색을 살린 흑백 소묘",
    "ffffff e3e2df c0c0bc 808186 353740 777675",
  ],
  [
    "folk",
    "한국 민화",
    "평면적인 산수 구도, 오방색과 섬세한 장식 무늬, 고운 채색",
    "fbebc7 e5c892 76aaa1 237576 203e51 d35130",
  ],
];
export const subjects = [
  ["균형", "인물과 배경의 비중을 장면 의미에 따라 조절"],
  ["풍경 중심", "장소와 계절감을 넓게 담고 인물은 필요한 경우에만 작게 배치"],
  [
    "인물 중심",
    "화자의 감정이 보이는 표정과 손짓, 시선 위주의 중근경. 인물이 없는 장면에는 새 인물을 만들지 않기",
  ],
  ["사물 중심", "핵심 사물의 질감과 상징을 근접 구도로 강조"],
  ["인물 없는 풍경", "인물, 실루엣, 신체 일부 없이 자연과 공간만으로 표현"],
];
export const energies = [
  ["고요", "수평 구도와 긴 여백, 고정 시점, 공기와 빛의 미세한 변화"],
  ["서정적", "시선이 곡선을 따라 흐르는 구도, 부드러운 빛과 느린 접근"],
  [
    "생동감",
    "전경과 원경을 분리하고 바람에 흐르는 소재와 완만한 측면 이동 활용",
  ],
  [
    "역동적",
    "강한 대각선과 저각 시점, 명암 대비와 깊은 원근, 피사체를 따라가는 움직임. 급격한 흔들림은 피하기",
  ],
];
export type Art = { id: string; subject: number; energy: number };
export function validArt(a: Art) {
  return (
    !!a &&
    looks.some((l) => l[0] === a.id) &&
    Number.isInteger(a.subject) &&
    !!subjects[a.subject] &&
    Number.isInteger(a.energy) &&
    !!energies[a.energy]
  );
}
export function artText(a?: Art) {
  if (!a) return "";
  const l = looks.find((l) => l[0] === a.id)!;
  return [
    l[1] + " · " + l[2],
    subjects[a.subject].join(" · "),
    energies[a.energy].join(" · "),
    "모든 장면에 이 화풍과 구도 지침을 우선 적용하고 낭송의 호흡을 유지하세요.",
  ].join("\n");
}
export function direction(style: string, a?: Art) {
  return [style, artText(a)].filter(Boolean).join("\n");
}
export function artKey(a: Art) {
  return [a.id, a.subject, a.energy].join("-");
}
