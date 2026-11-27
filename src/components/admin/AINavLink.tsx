/**
 * AINavLink — tautan "AI Studio" di sidebar admin (slot afterNavLinks).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 */

import React from "react";
import Link from "next/link";

export const AINavLink = () => (
  <Link
    href="/admin/ai-studio"
    className="nav__link"
    style={{ display: "block", padding: "4px 0", fontWeight: 500 }}
  >
    ✦ AI Studio
  </Link>
);

export default AINavLink;
