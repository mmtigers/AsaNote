"use client";

import { createSelectedChildStore } from "@note/core/family/selectedChild";
import { APP_ID } from "@/lib/appConfig";

// 最後に開いた子どもの美術館を、端末に覚えておく(実装は @note/core。キーは `sakuhin-note:selectedChildId`)。
export const { getSelectedChildId, setSelectedChildId, useSelectedChildId } = createSelectedChildStore(APP_ID);
