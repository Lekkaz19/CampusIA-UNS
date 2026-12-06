"""Evalúa por HTTP sin usar ejemplos del corpus de adaptación como contexto."""
import argparse
import json
import statistics
import time
from collections import Counter
from pathlib import Path
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url", help="Origen de FastAPI, por ejemplo http://127.0.0.1:8001")
    parser.add_argument("--salida", default="dist/evaluacion-c3.json")
    args = parser.parse_args()
    expected, predicted, correct = Counter(), Counter(), Counter()
    checks = Counter()
    timings, errors = [], []
    rows = [json.loads(line) for line in Path("documentacion/corpus/prueba_independiente.jsonl").read_text("utf-8").splitlines()]
    for row in rows:
        request = Request(args.url.rstrip("/") + "/api/v1/asistente",
                          data=json.dumps({"mensaje": row["pregunta"], "contexto": row["contexto"]}).encode(),
                          headers={"Content-Type": "application/json"}, method="POST")
        start = time.perf_counter()
        with urlopen(request, timeout=10) as response:
            result = json.load(response)
        timings.append((time.perf_counter() - start) * 1000)
        goal, actual = row["intencion"], result["intencion"]
        expected[goal] += 1
        predicted[actual] += 1
        if goal == actual:
            correct[goal] += 1
        types = {action["tipo"] for action in result["acciones"]}
        flags = {"intencion": goal == actual}
        if row["destino"] is not None:
            flags["destino"] = result["contexto"]["destino"] == row["destino"]
        if row["origen"] is not None:
            flags["origen"] = result["contexto"]["origen"] == row["origen"]
        if row["accion"]:
            flags["accion"] = row["accion"] in types
        if row["ambiguo"]:
            flags["ambiguedad"] = "elegir" in types
        if row["variante"] in ("fuera_alcance", "falta_contexto") and not row["accion"]:
            flags["abstencion"] = not types
        for label, ok in flags.items():
            checks[label + "_total"] += 1
            checks[label + "_ok"] += int(ok)
        if not all(flags.values()):
            errors.append({"pregunta": row["pregunta"], "pruebas": flags, "intencion": actual, "respuesta": result["texto"]})
    per_intent = {}
    for label, count in expected.items():
        p = correct[label] / predicted[label] if predicted[label] else 0
        r = correct[label] / count
        per_intent[label] = {"precision": round(p, 3), "recobrado": round(r, 3),
                             "f1": round(2*p*r/(p+r), 3) if p+r else 0, "n": count}
    summary = {"casos": len(rows), "comprobaciones": dict(checks), "por_intencion": per_intent,
               "mediana_ms": round(statistics.median(timings), 2),
               "p95_ms": round(sorted(timings)[int((len(timings)-1)*.95)], 2), "errores": errors}
    target = Path(args.salida)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(summary, ensure_ascii=False, indent=2)+"\n", "utf-8")
    print(json.dumps({key: value for key,value in summary.items() if key != "errores"}, ensure_ascii=False))


if __name__ == "__main__":
    main()
