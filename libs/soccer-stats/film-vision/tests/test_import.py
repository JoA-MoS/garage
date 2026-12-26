import cv2

import film_vision


def test_import():
    assert film_vision.__doc__
    assert cv2.__version__
