export type StyleTier = "main" | "extra";
export type StyleCategory = "live" | "paint" | "anime" | "art";

export type VisualStyle = {
  id: string;
  name: string;
  tier: StyleTier;
  category: StyleCategory;
  summary: string;
  lookPrompt: string;
  motionPrompt: string;
  avoidPrompt: string;
  palette: string;
  previewAsset: string;
  previewPrompt: string;
  monochrome?: boolean;
  keywords: string;
  reasonHint: string;
};

export const STYLES: readonly VisualStyle[] = [
  // ── 기본 12종: Row 1 (실사 1~3) ──
  {
    id: "natural",
    name: "자연 실사",
    tier: "main",
    category: "live",
    summary: "과장 없는 4K 자연광 실사, 실제 렌즈 심도와 담백한 색감",
    lookPrompt:
      "자연 실사 · 과장 없는 자연광과 사실적인 피부·사물 질감, 35mm~50mm 표준 렌즈의 자연스러운 피사계 심도, 꾸밈없는 담백한 색감",
    motionPrompt:
      "실제 촬영 카메라처럼 절제된 호흡의 미세한 움직임, 자연스러운 바람·빛·표정 변화",
    avoidPrompt: "과도한 HDR, 인위적 네온 보정, 만화·회화풍 변형 금지",
    palette: "9ab8d4 dce6ee 6c8070 435a4b 24332a e7c98f",
    previewAsset: "./style-previews/natural.webp",
    previewPrompt:
      "Natural 4K live-action photograph of a quiet sunlit rural path beside a clear stream in early morning, 50mm lens, authentic textures, soft natural daylight, balanced true-to-life colors, no text, no watermark.",
    keywords: "일상|수필|산책|거리|아침|햇살|오늘|생활|사람|현실",
    reasonHint: "담백한 일상·수필 정서에 어울리는 자연스러운 실사 표현",
  },
  {
    id: "cinema",
    name: "시네마틱 영화",
    tier: "main",
    category: "live",
    summary: "극장판 영화의 깊이 있는 조명, 아나모픽 보케와 풍부한 감정선",
    lookPrompt:
      "시네마틱 영화 · 극장용 시네마 렌즈와 얕은 피사계 심도, 명암 대비가 살아 있는 영화적 조명과 깊이 있는 색 보정",
    motionPrompt:
      "서서히 밀고 들어가는 영화적 카메라 워크, 감정의 여운을 살리는 느린 시선 이동",
    avoidPrompt: "저화질 캠코더 느낌, 평면적인 형광등 조명, 과장된 특수효과 금지",
    palette: "1f3550 c88b5a 4d687d 2d4354 14202b f2c47c",
    previewAsset: "./style-previews/cinema.webp",
    previewPrompt:
      "Cinematic 35mm film still of a solitary wooden bench overlooking a misty valley at golden hour, anamorphic depth of field, rich filmic lighting and gentle lens glow, dramatic shadow contrast, no text, no subtitles.",
    keywords: "이야기|서사|여운|그리움|밤|노을|드라마|감정|인생|기억",
    reasonHint: "감정선과 서사가 깊은 작품에 어울리는 영화적 화면 연출",
  },
  {
    id: "film",
    name: "감성 필름",
    tier: "main",
    category: "live",
    summary: "35mm 아날로그 필름 입자, 부드러운 역광과 향수 어린 색조",
    lookPrompt:
      "감성 필름 · 35mm 아날로그 필름 사진 질감, 고운 필름 입자, 부드러운 황혼 역광과 살짝 바랜 따뜻한 색감",
    motionPrompt:
      "손으로 들고 찍은 듯한 아주 미세하고 부드러운 흔들림, 빛 번짐과 느린 시간 흐름",
    avoidPrompt: "지나치게 선명한 디지털 샤프닝, 차가운 플라스틱 질감 금지",
    palette: "637887 e8b997 b28b75 545957 202e35 f8e0a0",
    previewAsset: "./style-previews/film.webp",
    previewPrompt:
      "Nostalgic 35mm Kodak Portra film photograph of warm late-afternoon light streaming across a quiet wooden window sill with dust motes in the air, subtle film grain, soft halation, gentle warm shadows, no text.",
    keywords: "추억|회상|옛날|편지|오후|햇빛|필름|그때|청춘|계절",
    reasonHint: "회상과 향수가 담긴 문학·시 낭송에 어울리는 필름 질감",
  },

  // ── 기본 12종: Row 2 (실사 4~6) ──
  {
    id: "nature",
    name: "자연 다큐멘터리",
    tier: "main",
    category: "live",
    summary: "광활한 자연과 미세한 생태를 선명하게 담는 다큐멘터리 실사",
    lookPrompt:
      "자연 다큐멘터리 · 광활한 대자연의 웅장한 스케일과 초근접 생태 디테일, 맑고 사실적인 자연광과 선명한 질감",
    motionPrompt:
      "안정적인 롱테이크와 부드러운 항공·패닝 시점, 구름·물결·식물의 사실적 움직임",
    avoidPrompt: "인위적 판타지 발광, 과도한 색 필터, 연출된 세트장 느낌 금지",
    palette: "4f8cb8 cde5f5 4a7d5c 2d5a42 183328 e8d48b",
    previewAsset: "./style-previews/nature.webp",
    previewPrompt:
      "High-definition nature documentary still of morning mist drifting over ancient pine ridges and a winding river, crisp natural daylight, BBC Earth cinematography style, realistic textures, no text.",
    keywords: "자연|산|바다|숲|하늘|강|바람|계절|생명|새|별|우주",
    reasonHint: "자연 풍경과 생태 묘사가 중심인 작품에 적합한 다큐 실사",
  },
  {
    id: "period",
    name: "시대극 영화",
    tier: "main",
    category: "live",
    summary: "고전 의상·건축·자연광을 고증감 있게 담아낸 중후한 시대극 실사",
    lookPrompt:
      "시대극 영화 · 역사적 공간과 전통·고전 건축, 천연 직물과 흙·나무 질감, 촛불과 자연 채광이 어우러진 중후한 영화 톤",
    motionPrompt:
      "장중하고 절제된 카메라 이동, 바람에 날리는 옷자락과 촛불·먼지의 고요한 움직임",
    avoidPrompt: "현대적 소품·건물·조명, 원작에 없는 타 문화 의상 임의 혼합 금지",
    palette: "7c6d5a d9c7a8 8c765c 4f4335 241e18 e0a85c",
    previewAsset: "./style-previews/period.webp",
    previewPrompt:
      "Historical period film still of a quiet stone courtyard and timber eaves illuminated by warm lantern light at dusk, authentic natural fabrics and weathered wood textures, muted earthy cinema palette, no text.",
    keywords: "성경|고전|역사|옛|왕|제자|광야|마을|사막|전통|선비|기도|말씀",
    reasonHint: "성경 이야기·고전 서사에 어울리는 중후한 시대극 영화 톤",
  },
  {
    id: "dream",
    name: "몽환적 실사",
    tier: "main",
    category: "live",
    summary: "안개·윤슬·부드러운 빛 번짐이 감도는 시적이고 몽환적인 실사",
    lookPrompt:
      "몽환적 실사 · 실사 기반에 옅은 안개와 부드러운 빛 번짐(글로우), 몽환적인 얕은 심도와 시적인 파스텔 광선",
    motionPrompt:
      "부유하듯 느리게 미끄러지는 카메라, 빛 입자와 물결·안개의 꿈결 같은 흐름",
    avoidPrompt: "거칠고 딱딱한 뉴스 화면, 어지러운 빠른 컷 전환 금지",
    palette: "8f87b8 e8d4e6 7892b5 4a5b7c 202842 ffe8b8",
    previewAsset: "./style-previews/dream.webp",
    previewPrompt:
      "Dreamy poetic live-action still of soft twilight mist and floating warm light bokeh over a tranquil meadow, ethereal glow, shallow depth of field, delicate lavender and gold hues, no text.",
    keywords: "꿈|안개|달빛|별빛|기도|영혼|그리움|신비|고요|새벽|빛",
    reasonHint: "서정시·명상·감성 에세이에 어울리는 시적이고 몽환적인 실사",
  },

  // ── 기본 12종: Row 3 (회화 1~3) ──
  {
    id: "water",
    name: "투명 수채화",
    tier: "main",
    category: "paint",
    summary: "한지에 스며드는 맑은 물감과 부드러운 번짐, 투명한 여백",
    lookPrompt:
      "투명 수채화 · 한지·수채화지 결에 스며드는 맑은 안료와 부드러운 물 번짐, 투명하게 겹친 색층과 여백의 미",
    motionPrompt:
      "물감이 번지듯 부드러운 화면 흐름, 꽃잎·물결·구름의 잔잔한 흔들림",
    avoidPrompt: "두꺼운 플라스틱 3D 광택, 과도하게 어두운 검은 윤곽선 금지",
    palette: "fceada f9c7b4 91babc 486d77 244559 f49086",
    previewAsset: "./style-previews/water.webp",
    previewPrompt:
      "Delicate transparent watercolor painting on textured cold-press paper of spring blossoms overhanging a calm pale-blue pond, soft wet-on-wet washes, luminous white paper highlights, no text.",
    keywords: "봄|꽃|비|물|안개|여운|풀|이슬|맑은|시",
    reasonHint: "맑고 투명한 서정시와 감성 문학에 어울리는 수채화 질감",
  },
  {
    id: "ink",
    name: "수묵 담채",
    tier: "main",
    category: "paint",
    summary: "먹의 농담과 마른 붓 갈필, 운무와 화선지의 깊은 여백",
    lookPrompt:
      "수묵 담채 · 화선지 위 먹의 농담과 마른 붓의 갈필, 옅은 청록·주홍 담채와 운무가 살아 있는 동양 수묵화",
    motionPrompt:
      "운무가 천천히 피어오르고 먹빛이 고요히 숨 쉬는 느린 수평 호흡",
    avoidPrompt: "화려한 원색 네온, 현대적 3D 광택, 빽빽하게 채운 구도 금지",
    palette: "fcf8e9 e1e3dc b9c2bc 758788 28393b be4937",
    previewAsset: "./style-previews/ink.webp",
    previewPrompt:
      "Traditional East Asian ink-wash painting with subtle mineral tint on mulberry hanji paper, misty mountain silhouettes, expressive dry brushwork, generous negative space, tiny vermilion accent, no text.",
    keywords: "달|고요|겨울|바람|산|눈|여백|먹|동양|고전|시조",
    reasonHint: "여백과 절제된 호흡이 중요한 한국 시·고전 작품에 적합",
  },
  {
    id: "oil",
    name: "인상파 유화",
    tier: "main",
    category: "paint",
    summary: "두꺼운 붓질과 풍부한 빛의 색채 분할이 살아 있는 회화",
    lookPrompt:
      "인상파 유화 · 캔버스 위 짧고 두꺼운 임파스토 붓질, 햇빛과 그림자를 다채로운 색채로 분할해 담은 인상파 유화",
    motionPrompt:
      "빛의 반짝임과 붓 터치가 살아 숨 쉬듯 흐르는 우아하고 느린 카메라 이동",
    avoidPrompt: "매끄러운 벡터 그래픽, 단조로운 단색 배경 금지",
    palette: "a5d4ed ffd995 a1af88 477f65 1e4852 f7b858",
    previewAsset: "./style-previews/oil.webp",
    previewPrompt:
      "Impressionist oil painting on canvas of a sunlit garden path and swaying golden trees, rich impasto brushstrokes, broken sunlight and cool violet shadows, Monet-inspired luminosity, no text.",
    keywords: "햇빛|들판|정원|노을|가을|빛|풍경|색채|따뜻",
    reasonHint: "빛과 색채의 변화가 풍부한 서정적 풍경 작품에 적합",
  },

  // ── 기본 12종: Row 4 (애니메이션 1~3) ──
  {
    id: "book",
    name: "그림책 삽화",
    tier: "main",
    category: "anime",
    summary: "색연필·과슈 질감과 둥근 형태, 포근한 동화책 삽화",
    lookPrompt:
      "그림책 삽화 · 색연필과 부드러운 과슈 질감, 둥글고 정감 있는 형태와 따뜻한 파스텔 톤의 어린이 그림책 일러스트",
    motionPrompt:
      "그림책 페이지를 넘기듯 다정하고 완만한 움직임, 부드러운 바람과 작은 동작",
    avoidPrompt: "공포스럽거나 지나치게 어두운 명암, 날카로운 실사 공포감 금지",
    palette: "9ad6df fff1c8 b3d18c 608d59 305161 f4734d",
    previewAsset: "./style-previews/book.webp",
    previewPrompt:
      "Warm children's picture-book illustration in colored pencil and soft gouache, a cozy cottage nestled in a gentle green hill with soft clouds and warm sunlight, rounded friendly shapes, no text.",
    keywords: "동화|아이|어린이|가족|동물|숲|친구|따뜻|엄마|아빠|별",
    reasonHint: "어린이 동화와 따뜻한 가족 이야기에 어울리는 그림책 화풍",
  },
  {
    id: "cel",
    name: "2D 애니메이션",
    tier: "main",
    category: "anime",
    summary: "선명한 선화와 맑은 배경 미술, 감성적인 극장판 2D 애니메이션",
    lookPrompt:
      "2D 애니메이션 · 깔끔한 선화와 두 단계 셀 명암, 손으로 그린 듯한 맑은 하늘과 섬세한 빛의 극장판 2D 애니메이션 미술",
    motionPrompt:
      "부드러운 2D 프레임 애니메이션, 바람에 흩날리는 머리카락·풀잎·구름의 경쾌한 움직임",
    avoidPrompt: "어색한 3D 폴리곤, 과도한 실사 피부 모공, 흐릿한 뭉개짐 금지",
    palette: "55ade3 d4f5ff 80c4ca 29848d 174674 fbd668",
    previewAsset: "./style-previews/cel.webp",
    previewPrompt:
      "Hand-painted 2D theatrical anime background art of a bright summer sky with towering cumulus clouds above a quiet hillside station, crisp cel-shaded lighting, rich atmospheric depth, no text.",
    keywords: "청춘|하늘|구름|여름|모험|소녀|소년|애니|기차|바람",
    reasonHint: "맑은 감성과 생동감 있는 이야기에 어울리는 2D 애니메이션",
  },
  {
    id: "anim3d",
    name: "3D 애니메이션",
    tier: "main",
    category: "anime",
    summary: "부드러운 입체 조명과 세밀한 질감의 극장판 3D 애니메이션",
    lookPrompt:
      "3D 애니메이션 · 부드러운 글로벌 일루미네이션과 따뜻한 서브서피스 스캐터링, 섬세한 직물·자연 질감의 극장판 3D CGI 애니메이션",
    motionPrompt:
      "유연하고 깊이감 있는 3D 카메라 패럴랙스, 자연스럽고 생동감 있는 캐릭터·배경 움직임",
    avoidPrompt: "거친 저폴리곤 게임 그래픽, 불쾌한 골짜기 실사 혼합 금지",
    palette: "5b9be6 dbeeff 78b39c 3e6e68 1d3347 ffbe6b",
    previewAsset: "./style-previews/anim3d.webp",
    previewPrompt:
      "Feature-film 3D CGI animation still of a whimsical sunlit forest clearing with soft volumetric light rays, stylized rich textures, warm cinematic global illumination, Pixar-inspired craft, no text.",
    keywords: "모험|동화|아이|우주|동물|상상|기적|이야기|빛",
    reasonHint: "입체감과 몰입감이 필요한 동화·이야기 영상에 적합한 3D 애니메이션",
  },

  // ── 추가 스타일 6종 (기존 ID 6개 보존) ──
  {
    id: "paper",
    name: "종이 콜라주",
    tier: "extra",
    category: "art",
    summary: "겹친 색종이의 절단면과 얕은 그림자로 입체감을 주는 페이퍼 아트",
    lookPrompt:
      "종이 콜라주 · 여러 겹으로 오려 붙인 색종이의 결, 선명한 절단면과 부드러운 층별 그림자로 깊이를 만든 페이퍼 컷 아트",
    motionPrompt:
      "종이 층이 미세하게 어긋나며 움직이는 부드러운 스톱모션 느낌의 패럴랙스",
    avoidPrompt: "매끈한 사진 실사, 디지털 네온 글로우 금지",
    palette: "ffebce f5c29a de8e75 995375 3c3457 ffda66",
    previewAsset: "./style-previews/paper.webp",
    previewPrompt:
      "Layered paper-cut collage art of rolling hills and a warm setting sun, visible handmade craft paper fibers, delicate drop shadows between cut layers, warm terracotta and cream tones, no text.",
    keywords: "공예|종이|동화|상상|소품|아기자기",
    reasonHint: "아기자기하고 독창적인 페이퍼 아트 분위기 연출",
  },
  {
    id: "wood",
    name: "목판화",
    tier: "extra",
    category: "art",
    summary: "조각칼의 힘찬 사선과 평평한 색면, 선명한 먹색 윤곽의 판화",
    lookPrompt:
      "목판화 · 나무판에 조각칼이 지나간 힘찬 선과 결, 절제된 평면 색면과 굵고 선명한 먹색 윤곽의 전통 목판화",
    motionPrompt:
      "판화의 힘찬 선을 유지하며 서서히 이동하는 절제된 시점과 미세한 질감 흔들림",
    avoidPrompt: "부드러운 3D 그라데이션, 사진 실사 피부 질감 금지",
    palette: "eeddbb eeddbb b09775 496677 1e3340 cd432e",
    previewAsset: "./style-previews/wood.webp",
    previewPrompt:
      "Traditional woodblock print artwork of dramatic pine trees and ocean waves, bold carved chisel lines, flat earthy ink blocks, textured cream paper grain, deep indigo and cinnabar accents, no text.",
    keywords: "역사|항거|힘|겨울|민중|소나무|파도|판화",
    reasonHint: "강렬한 의지와 묵직한 메시지를 담는 목판화 표현",
  },
  {
    id: "pastel",
    name: "오일 파스텔",
    tier: "extra",
    category: "art",
    summary: "두툼하고 포근한 분필 결, 노을빛 그라데이션의 파스텔 회화",
    lookPrompt:
      "오일 파스텔 · 거친 종이 위에 문지른 두툼하고 포근한 파스텔 결, 라벤더와 장밋빛 노을이 부드럽게 섞이는 감성 색채",
    motionPrompt:
      "포근한 색감이 천천히 번지고 흔들리는 느리고 따뜻한 화면 움직임",
    avoidPrompt: "차가운 금속성 광택, 날카로운 직선 벡터 금지",
    palette: "b5adec fbd3c8 c59bc7 836fa5 494873 ff9b8b",
    previewAsset: "./style-previews/pastel.webp",
    previewPrompt:
      "Soft oil pastel drawing on textured paper of a tranquil lavender and rose twilight sky over quiet hills, rich waxy chalk strokes, gentle blended gradients, warm nostalgic mood, no text.",
    keywords: "노을|저녁|사랑|위로|포근|파스텔|봄|꽃",
    reasonHint: "포근한 위로와 감성적 색채를 살리는 오일 파스텔",
  },
  {
    id: "night",
    name: "판타지 회화",
    tier: "extra",
    category: "art",
    summary: "깊은 남색·보랏빛 심도와 은은한 발광 입자의 디지털 판타지 회화",
    lookPrompt:
      "판타지 회화 · 깊은 남색과 보랏빛 대기 원근, 은은한 발광과 작은 빛 입자가 떠다니는 고밀도 디지털 컨셉 회화",
    motionPrompt:
      "빛 입자와 별빛이 천천히 떠오르며 신비롭게 흐르는 느린 시네마틱 카메라",
    avoidPrompt: "평범한 형광등 실내 사진, 거친 스케치 선 금지",
    palette: "172456 815baf 634e94 383775 141c43 ffe9a8",
    previewAsset: "./style-previews/night.webp",
    previewPrompt:
      "Ethereal fantasy digital painting of a starlit ancient forest with softly glowing fireflies and a luminous crescent moon, deep indigo and violet atmosphere, painterly light particles, no text.",
    keywords: "별|밤|우주|꿈|신비|판타지|기적|빛|환상",
    reasonHint: "밤하늘·신비·환상적 상상력을 극대화하는 판타지 회화",
  },
  {
    id: "mono",
    name: "흑백 드로잉",
    tier: "extra",
    category: "art",
    summary: "연필 해칭과 섬세한 명암, 종이의 흰색을 살린 흑백 소묘",
    lookPrompt:
      "흑백 드로잉 · 흑연 연필의 섬세한 해칭과 깊은 명암 단계, 종이의 흰 여백을 살린 순수 흑백 소묘(무채색)",
    motionPrompt:
      "종이 위 연필선이 고요히 숨 쉬듯 미세하게 살아 움직이는 절제된 화면",
    avoidPrompt: "유채색·원색 채색, 화려한 컬러 조명, 3D 광택 금지",
    palette: "ffffff e3e2df c0c0bc 808186 353740 777675",
    previewAsset: "./style-previews/mono.webp",
    previewPrompt:
      "Fine graphite pencil sketch on off-white cotton paper of an old stone bridge and bare winter trees, delicate cross-hatching, rich tonal shading, pure monochrome black and white, no color, no text.",
    monochrome: true,
    keywords: "고독|흑백|기억|겨울|그림자|침묵|회고|드로잉",
    reasonHint: "절제된 고독과 깊은 사유를 담는 순수 흑백 소묘",
  },
  {
    id: "folk",
    name: "한국 민화",
    tier: "extra",
    category: "art",
    summary: "평면 산수 구도와 오방색, 섬세한 장식 무늬의 한국 전통 민화",
    lookPrompt:
      "한국 민화 · 평면적이고 해학적인 전통 산수 구도, 오방색의 고운 채색과 섬세한 전통 장식 무늬, 장지 질감",
    motionPrompt:
      "전통 병풍 그림이 살아 움직이듯 단아하고 리듬감 있는 완만한 움직임",
    avoidPrompt: "서양 3D 실사 렌더링, 현대 도시 간판·네온 금지",
    palette: "fbebc7 e5c892 76aaa1 237576 203e51 d35130",
    previewAsset: "./style-previews/folk.webp",
    previewPrompt:
      "Traditional Korean Minhwa folk painting on warm hanji paper depicting stylized pine branches, soft clouds, and a red sun in five traditional colors (Obangsaek), flat decorative perspective, delicate brushwork, no text.",
    keywords: "한국|전통|민화|호랑이|소나무|달|해|옛이야기|전래",
    reasonHint: "전래 동화·한국 전통 정서에 어울리는 민화 화풍",
  },
] as const;

export const MAIN_STYLES = STYLES.filter((s) => s.tier === "main");
export const EXTRA_STYLES = STYLES.filter((s) => s.tier === "extra");

// Backward-compatible tuple array [id, name, summary, palette] for existing consumers & tests.
export const looks: string[][] = STYLES.map((s) => [
  s.id,
  s.name,
  s.summary,
  s.palette,
]);

const STYLE_ALIAS: Record<string, string> = { real: "natural", docu: "nature" };

export function styleById(id?: string): VisualStyle | undefined {
  if (!id) return undefined;
  const resolved = STYLE_ALIAS[id] ?? id;
  return STYLES.find((s) => s.id === resolved);
}

// Keep exact existing indices 0..4 for backward compatibility.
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

// Keep exact existing indices 0..3 for backward compatibility.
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

export const TONES = [
  { id: "auto", label: "AI 추천", prompt: "" },
  { id: "natural", label: "자연스러운", prompt: "자연스럽고 균형 잡힌 색감" },
  { id: "warm", label: "따뜻한", prompt: "따뜻하고 포근한 황금빛 색조" },
  { id: "cool", label: "차가운", prompt: "차분하고 서늘한 청색 계열 색감" },
  { id: "bw", label: "흑백", prompt: "색채를 배제한 순수 흑백 명암 톤" },
] as const;

export const LIGHTS = [
  { id: "auto", label: "AI 추천", prompt: "" },
  { id: "natural", label: "자연광", prompt: "시간대에 맞는 사실적인 자연광" },
  { id: "soft", label: "부드러운 빛", prompt: "그림자가 완만한 부드러운 확산광" },
  { id: "dramatic", label: "극적인 빛", prompt: "명암 대비가 깊은 극적인 키아로스쿠로 조명" },
  { id: "backlight", label: "역광", prompt: "피사체 윤곽을 살리는 은은한 역광과 빛 번짐" },
] as const;

export const CAMERAS = [
  { id: "auto", label: "AI 추천", still: "", motion: "" },
  { id: "static", label: "고정", still: "흔들림 없이 정돈된 고정 구도", motion: "카메라는 완전히 고정 유지" },
  { id: "push", label: "느린 접근", still: "깊이감이 느껴지는 전진 시선 구도", motion: "피사체를 향해 아주 천천히 전진(push-in)" },
  { id: "pan", label: "측면 이동", still: "넓은 수평 파노라마 구도", motion: "수평으로 부드럽게 측면 이동(pan/track)" },
  { id: "track", label: "추적", still: "피사체의 동선이 느껴지는 구도", motion: "피사체의 움직임을 안정적으로 따라가는 추적 촬영" },
  { id: "aerial", label: "항공", still: "높은 곳에서 내려다보는 부감(항공) 구도", motion: "높은 상공에서 천천히 내려다보며 활공하는 항공 시점" },
] as const;

export type ToneOpt = (typeof TONES)[number]["id"];
export type LightOpt = (typeof LIGHTS)[number]["id"];
export type CameraOpt = (typeof CAMERAS)[number]["id"];

export type Art = {
  id: string;
  subject: number;
  energy: number;
  v?: 2;
  tone?: ToneOpt;
  light?: LightOpt;
  camera?: CameraOpt;
};

const LEGACY_DESC: Record<string, string> = {
  water: "한지에 스며드는 맑은 물감과 부드러운 번짐, 분홍빛 꽃과 청록의 산등성이",
  ink: "먹의 농담과 마른 붓의 갈필, 운무와 화선지의 여백, 소량의 주홍색",
  oil: "짧고 두꺼운 붓질로 햇빛과 그림자를 여러 색으로 분할해 표현",
  film: "35mm 실사 사진, 옅은 필름 입자와 황혼 역광, 깊은 그림자",
  book: "색연필의 결, 둥근 윤곽과 따뜻한 파스텔 색조의 어린이 그림책",
  paper: "서로 겹친 색종이의 절단면과 얕은 그림자로 깊이를 표현",
  wood: "조각칼이 지나간 힘찬 사선과 평평한 색면, 먹색의 선명한 윤곽",
  pastel: "두툼하고 부드러운 분필 결, 라벤더와 장밋빛 노을의 그라데이션",
  cel: "선명한 선화와 두 단계 명암, 푸른 하늘과 맑은 구름의 배경 미술",
  night: "남색과 보랏빛 심도, 은은한 발광과 작은 빛 입자를 살린 디지털 회화",
  mono: "연필 해칭, 섬세한 명암 단계와 종이의 흰색을 살린 흑백 소묘",
  folk: "평면적인 산수 구도, 오방색과 섬세한 장식 무늬, 고운 채색",
};

export function isLegacyArt(a?: Art) {
  return (
    !!a &&
    a.v !== 2 &&
    a.tone === undefined &&
    a.light === undefined &&
    a.camera === undefined &&
    Object.hasOwn(LEGACY_DESC, a.id)
  );
}

export function validArt(a: Art) {
  return (
    !!a &&
    !!styleById(a.id) &&
    Number.isInteger(a.subject) &&
    !!subjects[a.subject] &&
    Number.isInteger(a.energy) &&
    !!energies[a.energy] &&
    (a.v === undefined || a.v === 2) &&
    (a.tone === undefined || TONES.some((t) => t.id === a.tone)) &&
    (a.light === undefined || LIGHTS.some((l) => l.id === a.light)) &&
    (a.camera === undefined || CAMERAS.some((c) => c.id === a.camera))
  );
}

export type PromptTarget =
  | "storyboard"
  | "still-image"
  | "text-to-video"
  | "ref-to-video";

export function assemblePrompt(
  a?: Art,
  target: PromptTarget = "storyboard",
  opts: { hasCharacters?: boolean; extraStyle?: string } = {},
): string {
  if (!a) return opts.extraStyle?.trim() || "";
  const st = styleById(a.id);
  if (!st) return opts.extraStyle?.trim() || "";

  const lines: string[] = [];
  const subj = subjects[a.subject];
  const eng = energies[a.energy];
  const toneId: ToneOpt = st.monochrome
    ? "bw"
    : a.tone && a.tone !== "auto"
      ? a.tone
      : "auto";
  const lightId: LightOpt = a.light && a.light !== "auto" ? a.light : "auto";
  const camId: CameraOpt = a.camera && a.camera !== "auto" ? a.camera : "auto";

  const toneObj = TONES.find((t) => t.id === toneId);
  const lightObj = LIGHTS.find((l) => l.id === lightId);
  const camObj = CAMERAS.find((c) => c.id === camId);

  // Conflict resolution: static camera + dynamic energy -> keep camera locked, move subjects only.
  const staticDynamic = camId === "static" && a.energy === 3;
  const energyText = staticDynamic
    ? `${eng[0]} · 강한 대각선과 깊은 원근, 카메라는 고정하고 피사체와 환경의 역동적 움직임만 표현`
    : eng.join(" · ");

  // Conflict resolution: no-character scene or subject === 4 -> enforce zero people.
  const subjectText =
    a.subject === 4 || opts.hasCharacters === false
      ? `${subj[0]} · 인물, 실루엣, 신체 일부를 추가하지 않고 공간과 사물만으로 표현`
      : subj.join(" · ");

  const stillEnergy = [
    "수평 구도와 긴 여백, 고요하고 절제된 정적 분위기",
    "곡선 시선 구도와 부드러운 빛의 서정적 분위기",
    "전경과 원경이 분리된 생동감 있는 공간 구도",
    "강한 대각선과 저각 시점, 깊은 원근과 명암 대비가 돋보이는 역동적 구도",
  ][a.energy];

  if (target === "still-image") {
    lines.push(st.lookPrompt);
    lines.push(`화면 구성 · ${subjectText}`);
    lines.push(`분위기 · ${eng[0]} (${stillEnergy})`);
    if (toneObj?.prompt) lines.push(`색감 · ${toneObj.prompt}`);
    if (lightObj?.prompt) lines.push(`조명 · ${lightObj.prompt}`);
    if (camObj?.still) lines.push(`구도 시점 · ${camObj.still}`);
    if (opts.extraStyle?.trim()) lines.push(`추가 연출 · ${opts.extraStyle.trim()}`);
    lines.push(`제외 · ${st.avoidPrompt}. 원작에 없는 시대·소품·인물 임의 추가 금지`);
  } else if (target === "text-to-video") {
    lines.push(st.lookPrompt);
    lines.push(`움직임 · ${st.motionPrompt}`);
    lines.push(`화면 구성 · ${subjectText}`);
    lines.push(`역동성 · ${energyText}`);
    if (toneObj?.prompt) lines.push(`색감 · ${toneObj.prompt}`);
    if (lightObj?.prompt) lines.push(`조명 · ${lightObj.prompt}`);
    if (camObj?.motion) {
      lines.push(
        staticDynamic
          ? "카메라 · 카메라는 완전히 고정하고 피사체와 배경 요소만 역동적으로 움직임"
          : `카메라 · ${camObj.motion}`,
      );
    }
    if (opts.extraStyle?.trim()) lines.push(`추가 연출 · ${opts.extraStyle.trim()}`);
    lines.push(
      `제외 · ${st.avoidPrompt}. 대사·자막·글자·로고·배경음악 생성 금지. 원작에 없는 시대·소품·인물 임의 추가 금지`,
    );
  } else if (target === "ref-to-video") {
    lines.push(`${st.name} · 첨부된 기준 이미지의 화풍·색감·인물·구도를 유지하며 자연스럽게 이어서 움직임`);
    lines.push(`움직임 · ${st.motionPrompt}`);
    lines.push(`화면 구성 · ${subjectText}`);
    lines.push(`역동성 · ${energyText}`);
    if (camObj?.motion) {
      lines.push(
        staticDynamic
          ? "카메라 · 카메라는 완전히 고정하고 피사체만 역동적으로 움직임"
          : `카메라 · ${camObj.motion}`,
      );
    }
    if (opts.extraStyle?.trim()) lines.push(`추가 연출 · ${opts.extraStyle.trim()}`);
    lines.push(`제외 · ${st.avoidPrompt}. 기준 이미지와 어긋나는 급격한 변형, 대사·자막·배경음악 금지`);
  } else {
    // storyboard
    lines.push(`${st.name} · ${st.summary}`);
    lines.push(`표현 지침 · ${st.lookPrompt}`);
    lines.push(`화면 구성 · ${subjectText}`);
    lines.push(`역동성 · ${energyText}`);
    const details = [
      toneObj?.prompt && `색감: ${toneObj.prompt}`,
      lightObj?.prompt && `조명: ${lightObj.prompt}`,
      camObj?.motion && `카메라: ${camObj.motion}`,
    ].filter(Boolean);
    if (details.length) lines.push(`세부 연출 · ${details.join(" / ")}`);
    if (opts.extraStyle?.trim()) lines.push(`추가 연출 · ${opts.extraStyle.trim()}`);
    lines.push(
      `모든 장면에 이 영상 스타일과 구도 지침을 우선 적용하고 낭송의 호흡을 유지하세요. 원작에 없는 시대·소품·인물을 임의로 추가하지 마세요.`,
    );
  }

  // Deduplicate identical lines while preserving order.
  return [...new Set(lines.map((l) => l.trim()).filter(Boolean))].join("\n");
}

export function artText(a?: Art) {
  if (!a) return "";
  if (isLegacyArt(a)) {
    const st = styleById(a.id)!;
    return [
      st.name + " · " + LEGACY_DESC[a.id],
      subjects[a.subject].join(" · "),
      energies[a.energy].join(" · "),
      "모든 장면에 이 화풍과 구도 지침을 우선 적용하고 낭송의 호흡을 유지하세요.",
    ].join("\n");
  }
  return assemblePrompt(a, "storyboard");
}

export function direction(style: string, a?: Art) {
  return [style, artText(a)].filter(Boolean).join("\n");
}

export function artKey(a: Art) {
  const base = [a.id, a.subject, a.energy];
  const hasDetail =
    (a.tone && a.tone !== "auto") ||
    (a.light && a.light !== "auto") ||
    (a.camera && a.camera !== "auto");
  return hasDetail
    ? [...base, a.tone ?? "auto", a.light ?? "auto", a.camera ?? "auto"].join("-")
    : base.join("-");
}

export type StyleRecommendation = {
  id: string;
  name: string;
  reason: string;
  score: number;
};

export function recommendStyles(text: string): StyleRecommendation[] {
  const hay = text || "";
  const scored = STYLES.map((s) => {
    const hits = s.keywords.split("|").filter((k) => k && hay.includes(k)).length;
    // Slightly prefer main 12 styles and cinema as default tie-breaker for new works.
    const tie = s.id === "cinema" ? 0.4 : s.tier === "main" ? 0.2 : 0;
    return {
      id: s.id,
      name: s.name,
      reason: s.reasonHint,
      score: hits + tie,
    };
  }).sort((a, b) => b.score - a.score);
  return scored.slice(0, 3);
}

export function previewPromptsList() {
  return STYLES.map((s) => ({
    id: s.id,
    name: s.name,
    tier: s.tier,
    assetPath: `public/style-previews/${s.id}.webp`,
    prompt: s.previewPrompt,
  }));
}
