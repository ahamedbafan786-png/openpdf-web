from __future__ import annotations

import math
import os
import re
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

import pymupdf as fitz  # PyMuPDF
import httpx

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "he",
    "in", "is", "it", "its", "of", "on", "that", "the", "to", "was", "were",
    "will", "with", "this", "these", "those", "or", "but", "not", "can", "could",
    "would", "should", "have", "had", "been", "being", "their", "they", "them",
    "which", "who", "whom", "what", "when", "where", "why", "how", "all", "any",
    "each", "more", "most", "other", "some", "such", "no", "nor", "only", "own",
    "same", "so", "than", "too", "very", "into", "over", "after", "before",
}


def extract_pdf_text(pdf_path: str, max_chars: int = 120_000) -> Tuple[str, int]:
    doc = fitz.open(pdf_path)
    pages = len(doc)
    parts: List[str] = []
    total_len = 0
    for idx in range(pages):
        txt = doc[idx].get_text("text").strip()
        if txt:
            parts.append(txt)
            total_len += len(txt)
            if total_len >= max_chars:
                break
    doc.close()
    full_text = "\n\n".join(parts)[:max_chars]
    return full_text, pages


def _split_sentences(text: str) -> List[str]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    raw = re.split(r"(?<=[.!?])\s+", cleaned)
    return [s.strip() for s in raw if len(s.strip()) >= 15]


def _tokenize(sentence: str) -> List[str]:
    words = re.findall(r"[a-zA-Z0-9]+", sentence.lower())
    return [w for w in words if w not in STOPWORDS and len(w) > 1]


def offline_textrank_summarize(text: str, max_sentences: int = 7, style: str = "bullet") -> str:
    sentences = _split_sentences(text)
    if not sentences:
        stripped = text.strip()
        return stripped[:500] if stripped else "No extractable text found in document."

    if len(sentences) <= max_sentences:
        chosen = sentences
    else:
        n = len(sentences)
        tokens_list = [Counter(_tokenize(s)) for s in sentences]
        norms = [math.sqrt(sum(v * v for v in c.values())) or 1.0 for c in tokens_list]

        # Build similarity matrix
        sim = [[0.0] * n for _ in range(n)]
        for i in range(n):
            ci = tokens_list[i]
            if not ci:
                continue
            for j in range(i + 1, n):
                cj = tokens_list[j]
                if not cj:
                    continue
                dot = sum(ci[w] * cj[w] for w in ci if w in cj)
                if dot > 0:
                    val = dot / (norms[i] * norms[j])
                    sim[i][j] = val
                    sim[j][i] = val

        # Power iteration PageRank
        scores = [1.0 / n] * n
        damping = 0.85
        for _ in range(25):
            new_scores = [0.0] * n
            for i in range(n):
                rank_sum = 0.0
                for j in range(n):
                    if i == j or sim[j][i] == 0.0:
                        continue
                    row_sum = sum(sim[j])
                    if row_sum > 0:
                        rank_sum += (sim[j][i] / row_sum) * scores[j]
                # Slight positional boost for opening sentences
                pos_boost = 0.12 if i < 2 else 0.0
                new_scores[i] = (1.0 - damping) / n + damping * rank_sum + pos_boost * (1.0 / n)
            scores = new_scores

        ranked_idx = sorted(range(n), key=lambda idx: scores[idx], reverse=True)[:max_sentences]
        ranked_idx.sort()  # Restore document reading order
        chosen = [sentences[idx] for idx in ranked_idx]

    style_clean = (style or "bullet").strip().lower()
    if style_clean == "paragraph":
        return " ".join(chosen)
    if style_clean == "executive":
        return "Executive Summary:\n\n" + "\n".join(f"- {s}" for s in chosen)
    return "\n".join(f"• {s}" for s in chosen)


def _call_openai_chat(
    prompt: str,
    system_prompt: str,
    api_key: str,
    model: str,
    base_url: str,
) -> str:
    url = base_url.rstrip("/") + "/chat/completions"
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
    }
    with httpx.Client(timeout=45.0) as client:
        resp = client.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()
    return data["choices"][0]["message"]["content"].strip()


def _call_ollama(
    prompt: str,
    system_prompt: str,
    model: str,
    ollama_url: str,
) -> str:
    url = ollama_url.rstrip("/") + "/api/generate"
    payload = {
        "model": model,
        "system": system_prompt,
        "prompt": prompt,
        "stream": False,
    }
    with httpx.Client(timeout=30.0) as client:
        resp = client.post(url, json=payload)
        resp.raise_for_status()
        data = resp.json()
    return str(data.get("response", "")).strip()


def summarize_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    provider = (opts.get("provider") or "auto").strip().lower()
    max_sentences = max(1, min(25, int(opts.get("max_sentences", 7))))
    style = str(opts.get("style") or "bullet")

    text, pages = extract_pdf_text(input_path)
    if not text.strip():
        summary = "No extractable text found in PDF (document may be scanned; run OCR first)."
        used_provider = "offline_empty"
    else:
        api_key = opts.get("api_key") or os.environ.get("OPENAI_API_KEY")
        base_url = opts.get("base_url") or os.environ.get("OPENAI_BASE_URL") or "https://api.openai.com/v1"
        ollama_url = opts.get("ollama_url") or os.environ.get("OLLAMA_URL") or "http://localhost:11434"
        openai_model = opts.get("model") or "gpt-4o-mini"
        ollama_model = opts.get("model") or os.environ.get("OLLAMA_MODEL") or "llama3.2"

        system_prompt = (
            "You are a concise technical document summarizer. Summarize accurately based only on the provided text."
        )
        user_prompt = f"Summarize the following document in {style} format (approx. {max_sentences} key points):\n\n{text[:24000]}"

        summary = ""
        used_provider = "offline_textrank"

        if provider in ("auto", "openai") and api_key:
            try:
                summary = _call_openai_chat(user_prompt, system_prompt, api_key, openai_model, base_url)
                used_provider = "openai"
            except Exception:
                if provider == "openai":
                    raise

        if not summary and provider in ("auto", "ollama"):
            try:
                summary = _call_ollama(user_prompt, system_prompt, ollama_model, ollama_url)
                if summary:
                    used_provider = "ollama"
            except Exception:
                if provider == "ollama":
                    raise

        if not summary:
            summary = offline_textrank_summarize(text, max_sentences=max_sentences, style=style)
            used_provider = "offline_textrank"

    with open(output_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(summary)

    return {
        "pages": pages,
        "summary_text": summary,
        "notes": f"Summarized {pages} page(s) using provider '{used_provider}'.",
    }


def translate_pdf(input_path: str, output_path: str, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    opts = options or {}
    target_lang = str(opts.get("target_language") or opts.get("language") or "Spanish")
    source_lang = str(opts.get("source_language") or "auto")
    provider = (opts.get("provider") or "auto").strip().lower()

    text, pages = extract_pdf_text(input_path)
    if not text.strip():
        translated = f"[Target Language: {target_lang}]\nNo extractable text found in PDF."
        used_provider = "offline_empty"
    else:
        api_key = opts.get("api_key") or os.environ.get("OPENAI_API_KEY")
        base_url = opts.get("base_url") or os.environ.get("OPENAI_BASE_URL") or "https://api.openai.com/v1"
        ollama_url = opts.get("ollama_url") or os.environ.get("OLLAMA_URL") or "http://localhost:11434"
        openai_model = opts.get("model") or "gpt-4o-mini"
        ollama_model = opts.get("model") or os.environ.get("OLLAMA_MODEL") or "llama3.2"

        system_prompt = (
            f"You are an accurate translator. Translate the user's text from {source_lang} to {target_lang}. "
            "Preserve structure and return only the translated text."
        )
        user_prompt = f"Translate to {target_lang}:\n\n{text[:24000]}"

        translated = ""
        used_provider = "offline_fallback"

        if provider in ("auto", "openai") and api_key:
            try:
                translated = _call_openai_chat(user_prompt, system_prompt, api_key, openai_model, base_url)
                used_provider = "openai"
            except Exception:
                if provider == "openai":
                    raise

        if not translated and provider in ("auto", "ollama"):
            try:
                translated = _call_ollama(user_prompt, system_prompt, ollama_model, ollama_url)
                if translated:
                    used_provider = "ollama"
            except Exception:
                if provider == "ollama":
                    raise

        if not translated:
            used_provider = "offline_fallback"
            translated = (
                f"[Offline Fallback Mode — Target Language: {target_lang}]\n"
                "No local Ollama server (http://localhost:11434) or OpenAI API key was configured.\n"
                "Extracted source text is preserved below for manual or connected-LLM translation:\n\n"
                f"{text}"
            )

    with open(output_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(translated)

    return {
        "pages": pages,
        "translated_text": translated,
        "notes": f"Processed translation to '{target_lang}' via '{used_provider}'.",
    }
