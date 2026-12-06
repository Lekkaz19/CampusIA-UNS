"""Clasificador neuronal compacto: trigramas dispersos, capa tanh y salida softmax."""
from collections import Counter
from math import exp, sqrt, tanh
from random import Random
from zlib import crc32

from backend.modules.mimi.dialogo import normalize_dialogue

BUCKETS = 192
HIDDEN = 16


def features(text):
    plain = normalize_dialogue(text)
    values = Counter()
    for word in plain.split():
        padded = '^' + word + '$'
        for token in [word, *(padded[i:i+3] for i in range(len(padded)-2))]:
            values[crc32(token.encode()) % BUCKETS] += 1
    factor = sqrt(sum(value*value for value in values.values())) or 1
    return tuple((key, value/factor) for key, value in sorted(values.items()))


class SmallIntentNetwork:
    def __init__(self, labels, seed=17):
        self.labels = tuple(sorted(labels))
        random = Random(seed)
        self.first = [[random.uniform(-.12, .12) for _ in range(HIDDEN)] for _ in range(BUCKETS)]
        self.hidden_bias = [0.] * HIDDEN
        self.last = [[random.uniform(-.12, .12) for _ in range(HIDDEN)] for _ in self.labels]
        self.output_bias = [0.] * len(self.labels)

    def forward(self, sparse):
        hidden = [tanh(bias + sum(self.first[index][column]*value for index, value in sparse))
                  for column, bias in enumerate(self.hidden_bias)]
        logits = [bias + sum(weight*value for weight, value in zip(row, hidden))
                  for row, bias in zip(self.last, self.output_bias)]
        stable = max(logits)
        weights = [exp(logit-stable) for logit in logits]
        scale = sum(weights)
        return hidden, [weight/scale for weight in weights]

    def predict(self, text):
        _, values = self.forward(features(text))
        choice = max(range(len(values)), key=values.__getitem__)
        return self.labels[choice], values[choice]

    def fit(self, examples, epochs=50):
        encoded = [(features(text), self.labels.index(label)) for text, label in examples]
        random = Random(51)
        for epoch in range(epochs):
            random.shuffle(encoded)
            rate = .16 / (1 + epoch / 40)
            for sparse, target in encoded:
                hidden, output = self.forward(sparse)
                output[target] -= 1
                gradient = [(1-value*value)*sum(delta*row[i] for delta, row in zip(output, self.last))
                            for i, value in enumerate(hidden)]
                for column, delta in enumerate(gradient):
                    self.hidden_bias[column] -= rate*delta
                    for index, value in sparse:
                        self.first[index][column] -= rate*delta*value
                for label_index, delta in enumerate(output):
                    self.output_bias[label_index] -= rate*delta
                    for column, value in enumerate(hidden):
                        self.last[label_index][column] -= rate*delta*value
