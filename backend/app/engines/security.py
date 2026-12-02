from __future__ import annotations

import os
from typing import Any, Dict, Iterable, Optional, Union

import pymupdf as fitz  # PyMuPDF

PERM_FLAGS = {
    "print": fitz.PDF_PERM_PRINT,
    "modify": fitz.PDF_PERM_MODIFY,
    "copy": fitz.PDF_PERM_COPY,
    "annotate": fitz.PDF_PERM_ANNOTATE,
    "forms": fitz.PDF_PERM_FORM,
    "accessibility": fitz.PDF_PERM_ACCESSIBILITY,
    "assemble": fitz.PDF_PERM_ASSEMBLE,
    "print_hq": fitz.PDF_PERM_PRINT_HQ,
}

PERMISSION_PRESETS = {
    "read-only": fitz.PDF_PERM_ACCESSIBILITY,
    "print-only": fitz.PDF_PERM_PRINT | fitz.PDF_PERM_PRINT_HQ | fitz.PDF_PERM_ACCESSIBILITY,
    "annotate-forms": (
        fitz.PDF_PERM_PRINT
        | fitz.PDF_PERM_PRINT_HQ
        | fitz.PDF_PERM_ANNOTATE
        | fitz.PDF_PERM_FORM
        | fitz.PDF_PERM_ACCESSIBILITY
    ),
    "full": (
        fitz.PDF_PERM_PRINT
        | fitz.PDF_PERM_PRINT_HQ
        | fitz.PDF_PERM_COPY
        | fitz.PDF_PERM_MODIFY
        | fitz.PDF_PERM_ANNOTATE
        | fitz.PDF_PERM_FORM
        | fitz.PDF_PERM_ACCESSIBILITY
        | fitz.PDF_PERM_ASSEMBLE
    ),
}


def build_permission_bitmask(
    preset: Optional[str] = None,
    permissions: Optional[Union[str, Iterable[str], Dict[str, bool]]] = None,
    allow_flags: Optional[Dict[str, Optional[bool]]] = None,
) -> int:
    mask = 0

    if preset and preset in PERMISSION_PRESETS:
        mask = PERMISSION_PRESETS[preset]
    else:
        mask |= fitz.PDF_PERM_ACCESSIBILITY

    if isinstance(permissions, str):
        for p in permissions.split(","):
            p_clean = p.strip().lower()
            if p_clean in PERM_FLAGS:
                mask |= PERM_FLAGS[p_clean]
            elif p_clean == "all":
                mask = PERMISSION_PRESETS["full"]
            elif p_clean == "none":
                mask = 0
    elif isinstance(permissions, dict):
        for key, enabled in permissions.items():
            k = key.strip().lower().removeprefix("allow_")
            if k in PERM_FLAGS:
                if enabled:
                    mask |= PERM_FLAGS[k]
                else:
                    mask &= ~PERM_FLAGS[k]
    elif isinstance(permissions, (list, tuple, set)):
        for p in permissions:
            p_clean = str(p).strip().lower()
            if p_clean in PERM_FLAGS:
                mask |= PERM_FLAGS[p_clean]
            elif p_clean == "all":
                mask = PERMISSION_PRESETS["full"]
            elif p_clean == "none":
                mask = 0

    if allow_flags:
        if allow_flags.get("allow_print"):
            mask |= fitz.PDF_PERM_PRINT
        if allow_flags.get("allow_print_hq"):
            mask |= fitz.PDF_PERM_PRINT | fitz.PDF_PERM_PRINT_HQ
        if allow_flags.get("allow_copy"):
            mask |= fitz.PDF_PERM_COPY
        if allow_flags.get("allow_modify"):
            mask |= fitz.PDF_PERM_MODIFY
        if allow_flags.get("allow_annotate"):
            mask |= fitz.PDF_PERM_ANNOTATE
        if allow_flags.get("allow_forms"):
            mask |= fitz.PDF_PERM_FORM
        if allow_flags.get("allow_assemble"):
            mask |= fitz.PDF_PERM_ASSEMBLE
        if allow_flags.get("allow_accessibility") is not None:
            if allow_flags["allow_accessibility"]:
                mask |= fitz.PDF_PERM_ACCESSIBILITY
            else:
                mask &= ~fitz.PDF_PERM_ACCESSIBILITY

    return mask


def decode_permissions(perm_int: int) -> Dict[str, bool]:
    return {
        "print_draft": bool(perm_int & fitz.PDF_PERM_PRINT),
        "print_hq": bool(perm_int & fitz.PDF_PERM_PRINT_HQ),
        "content_copy": bool(perm_int & fitz.PDF_PERM_COPY),
        "content_modify": bool(perm_int & fitz.PDF_PERM_MODIFY),
        "annotations": bool(perm_int & fitz.PDF_PERM_ANNOTATE),
        "form_filling": bool(perm_int & fitz.PDF_PERM_FORM),
        "accessibility": bool(perm_int & fitz.PDF_PERM_ACCESSIBILITY),
        "page_assembly": bool(perm_int & fitz.PDF_PERM_ASSEMBLE),
    }


def protect_pdf(
    input_path: str,
    output_path: str,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    opts = options or {}
    user_pwd = opts.get("user_password") or opts.get("user_pwd") or opts.get("password")
    owner_pwd = opts.get("owner_password") or opts.get("owner_pwd")
    input_pwd = opts.get("input_password") or opts.get("input_pwd")

    if not user_pwd and not owner_pwd:
        raise ValueError(
            "At least one password (user_password or owner_password) must be provided."
        )

    eff_user_pwd = user_pwd if user_pwd else ""
    eff_owner_pwd = owner_pwd if owner_pwd else user_pwd

    allow_flags = {
        "allow_print": opts.get("allow_print"),
        "allow_print_hq": opts.get("allow_print_hq"),
        "allow_copy": opts.get("allow_copy"),
        "allow_modify": opts.get("allow_modify"),
        "allow_annotate": opts.get("allow_annotate"),
        "allow_forms": opts.get("allow_forms"),
        "allow_assemble": opts.get("allow_assemble"),
        "allow_accessibility": opts.get("allow_accessibility"),
    }
    if any(v is not None for v in allow_flags.values()) or opts.get("preset") or opts.get("permissions"):
        permissions_mask = build_permission_bitmask(
            preset=opts.get("preset"),
            permissions=opts.get("permissions"),
            allow_flags=allow_flags,
        )
    else:
        permissions_mask = PERMISSION_PRESETS["read-only"]

    doc = fitz.open(input_path)
    if doc.is_encrypted and doc.needs_pass:
        if not input_pwd:
            doc.close()
            raise PermissionError("Input PDF is encrypted. Provide 'input_password' to open it.")
        if doc.authenticate(input_pwd) == 0:
            doc.close()
            raise PermissionError("Incorrect 'input_password' for encrypted PDF.")

    page_count = len(doc)
    meta = doc.metadata or {}
    meta["producer"] = opts.get("producer", "OpenPDF-Web")
    doc.set_metadata(meta)

    doc.save(
        output_path,
        encryption=fitz.PDF_ENCRYPT_AES_256,
        user_pw=eff_user_pwd,
        owner_pw=eff_owner_pwd,
        permissions=permissions_mask,
        garbage=4,
        deflate=True,
        clean=True,
    )
    doc.close()

    return {
        "pages": page_count,
        "permissions_mask": permissions_mask,
        "permissions_decoded": decode_permissions(permissions_mask),
        "output_size": os.path.getsize(output_path),
        "notes": "Encrypted with AES-256 (/AESV3, ISO 32000-2 R6).",
    }


def unlock_pdf(
    input_path: str,
    output_path: str,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    opts = options or {}
    password = opts.get("password") or opts.get("user_password") or opts.get("owner_password") or ""

    doc = fitz.open(input_path)
    was_encrypted = doc.is_encrypted
    if doc.is_encrypted:
        auth = doc.authenticate(password)
        if auth == 0 and doc.needs_pass:
            doc.close()
            raise PermissionError("Invalid password: unable to unlock PDF.")

    page_count = len(doc)
    doc.save(
        output_path,
        encryption=fitz.PDF_ENCRYPT_NONE,
        garbage=4,
        deflate=True,
        clean=True,
    )
    doc.close()

    return {
        "pages": page_count,
        "notes": (
            "PDF decrypted and restrictions removed."
            if was_encrypted
            else "Input PDF was not encrypted; saved clean unencrypted copy."
        ),
    }
